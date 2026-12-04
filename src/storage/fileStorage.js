const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const AdmZip = require('adm-zip');
const { getDataDir, DEFAULT_SETTINGS } = require('../config');
const { sha256 } = require('../utils/crypto');

class ConflictError extends Error {
  constructor(message) {
    super(message);
    this.name = 'ConflictError';
    this.status = 409;
  }
}

class FileStorage {
  constructor(dataDir = getDataDir()) {
    this.dataDir = path.resolve(dataDir);
    this.locks = new Map();
    this.ensureStructure();
  }

  ensureStructure() {
    const dirs = [
      '',
      'contracts',
      'templates',
      'clauses',
      'counterparties',
      'workflows',
      'delegations',
      'users',
      'roles',
      'masters',
      'settings',
      'notifications',
      'imports',
      'index',
      'audit',
      'backups',
      'tmp'
    ];
    for (const sub of dirs) {
      const full = sub ? path.join(this.dataDir, sub) : this.dataDir;
      if (!fs.existsSync(full)) {
        fs.mkdirSync(full, { recursive: true });
      }
    }
  }

  safePath(...segments) {
    const resolved = path.resolve(this.dataDir, ...segments);
    if (resolved !== this.dataDir && !resolved.startsWith(this.dataDir + path.sep)) {
      throw new Error('Invalid storage path traversal detected');
    }
    return resolved;
  }

  async withLock(key, fn) {
    const prev = this.locks.get(key) || Promise.resolve();
    let release;
    const current = new Promise((resolve) => {
      release = resolve;
    });
    const chained = prev.then(() => current);
    this.locks.set(key, chained);

    await prev;
    try {
      return await fn();
    } finally {
      release();
      if (this.locks.get(key) === chained) {
        this.locks.delete(key);
      }
    }
  }

  atomicWriteFileSync(targetPath, content) {
    const dir = path.dirname(targetPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    const tmpDir = this.safePath('tmp');
    if (!fs.existsSync(tmpDir)) {
      fs.mkdirSync(tmpDir, { recursive: true });
    }
    const tmpPath = path.join(tmpDir, `${Date.now()}-${crypto.randomUUID()}.tmp`);
    const fd = fs.openSync(tmpPath, 'w');
    try {
      if (Buffer.isBuffer(content)) {
        fs.writeSync(fd, content);
      } else {
        fs.writeSync(fd, String(content), 0, 'utf8');
      }
      fs.fsyncSync(fd);
    } finally {
      fs.closeSync(fd);
    }
    fs.renameSync(tmpPath, targetPath);
  }

  readJsonSync(relOrAbsPath, fallback = null) {
    const target = path.isAbsolute(relOrAbsPath)
      ? relOrAbsPath
      : this.safePath(relOrAbsPath);
    if (!fs.existsSync(target)) return fallback;
    try {
      const raw = fs.readFileSync(target, 'utf8');
      return JSON.parse(raw);
    } catch {
      return fallback;
    }
  }

  async writeJson(relOrAbsPath, data, expectedVersion = null) {
    const target = path.isAbsolute(relOrAbsPath)
      ? relOrAbsPath
      : this.safePath(relOrAbsPath);
    return this.withLock(`file:${target}`, async () => {
      if (expectedVersion !== null && expectedVersion !== undefined) {
        const existing = this.readJsonSync(target, null);
        const currentVer = existing && typeof existing.recordVersion === 'number' ? existing.recordVersion : 0;
        if (currentVer !== Number(expectedVersion)) {
          throw new ConflictError(
            `Concurrent modification detected (expected version ${expectedVersion}, found ${currentVer}). Please reload and retry.`
          );
        }
      }
      const next = Array.isArray(data)
        ? data
        : {
            ...data,
            recordVersion:
              typeof data.recordVersion === 'number' ? data.recordVersion + 1 : 1
          };
      this.atomicWriteFileSync(target, JSON.stringify(next, null, 2));
      return next;
    });
  }

  async readFileBuffer(relPath) {
    const target = this.safePath(relPath);
    if (!fs.existsSync(target)) return null;
    return fs.readFileSync(target);
  }

  async writeBinaryFile(relPath, buffer) {
    const target = this.safePath(relPath);
    return this.withLock(`file:${target}`, async () => {
      this.atomicWriteFileSync(target, buffer);
      return target;
    });
  }

  listJsonDirSync(relDir) {
    const dir = this.safePath(relDir);
    if (!fs.existsSync(dir)) return [];
    const items = [];
    for (const file of fs.readdirSync(dir)) {
      if (!file.endsWith('.json')) continue;
      const parsed = this.readJsonSync(path.join(dir, file), null);
      if (parsed) items.push(parsed);
    }
    return items;
  }

  listSubdirsSync(relDir) {
    const dir = this.safePath(relDir);
    if (!fs.existsSync(dir)) return [];
    return fs
      .readdirSync(dir, { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => d.name);
  }

  deleteFileSync(relPath) {
    const target = this.safePath(relPath);
    if (fs.existsSync(target)) {
      fs.unlinkSync(target);
    }
  }

  // Settings
  getSettings() {
    const saved = this.readJsonSync('settings/system.json', null);
    if (!saved) return { ...DEFAULT_SETTINGS, smtp: { ...DEFAULT_SETTINGS.smtp } };
    return {
      ...DEFAULT_SETTINGS,
      ...saved,
      smtp: { ...DEFAULT_SETTINGS.smtp, ...(saved.smtp || {}) }
    };
  }

  async saveSettings(settings) {
    return this.writeJson('settings/system.json', settings);
  }

  // Reference ID sequence
  async nextContractRefId() {
    return this.withLock('seq:contractRef', async () => {
      const seqFile = this.safePath('masters/sequence.json');
      const year = new Date().getFullYear();
      const seqData = this.readJsonSync(seqFile, { year, counter: 0 });
      const nextCounter = seqData.year === year ? seqData.counter + 1 : 1;
      await this.atomicWriteFileSync(
        seqFile,
        JSON.stringify({ year, counter: nextCounter }, null, 2)
      );
      return `CMS-${year}-${String(nextCounter).padStart(4, '0')}`;
    });
  }

  // Append-only tamper-evident chained audit log
  async appendAuditEntry({
    userId = 'system',
    userEmail = 'system@company.local',
    action,
    recordType,
    recordId,
    before = null,
    after = null,
    context = {}
  }) {
    return this.withLock('audit:append', async () => {
      const now = new Date();
      const monthKey = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
      const auditDir = this.safePath('audit');
      const auditFile = path.join(auditDir, `${monthKey}.jsonl`);
      const chainStateFile = path.join(auditDir, 'chain-state.json');
      const chainState = this.readJsonSync(chainStateFile, { lastHash: 'GENESIS', seq: 0 });

      const entryCore = {
        seq: chainState.seq + 1,
        timestamp: now.toISOString(),
        userId,
        userEmail,
        action,
        recordType,
        recordId,
        before,
        after,
        context,
        prevHash: chainState.lastHash
      };
      const entryHash = sha256(JSON.stringify(entryCore));
      const fullEntry = { ...entryCore, entryHash };

      fs.appendFileSync(auditFile, JSON.stringify(fullEntry) + '\n', 'utf8');
      this.atomicWriteFileSync(
        chainStateFile,
        JSON.stringify({ lastHash: entryHash, seq: fullEntry.seq }, null, 2)
      );
      return fullEntry;
    });
  }

  readAuditEntries({ recordId = null, action = null, userId = null, limit = 200 } = {}) {
    const auditDir = this.safePath('audit');
    if (!fs.existsSync(auditDir)) return [];
    const files = fs
      .readdirSync(auditDir)
      .filter((f) => f.endsWith('.jsonl'))
      .sort()
      .reverse();

    const results = [];
    for (const file of files) {
      const content = fs.readFileSync(path.join(auditDir, file), 'utf8');
      const lines = content.split('\n').filter(Boolean).reverse();
      for (const line of lines) {
        try {
          const entry = JSON.parse(line);
          if (recordId && entry.recordId !== recordId) continue;
          if (action && entry.action !== action) continue;
          if (userId && entry.userId !== userId) continue;
          results.push(entry);
          if (results.length >= limit) return results;
        } catch {
          // ignore malformed line
        }
      }
    }
    return results;
  }

  verifyAuditChain() {
    const auditDir = this.safePath('audit');
    if (!fs.existsSync(auditDir)) return { valid: true, totalEntries: 0 };
    const files = fs
      .readdirSync(auditDir)
      .filter((f) => f.endsWith('.jsonl'))
      .sort();

    let expectedPrevHash = 'GENESIS';
    let totalEntries = 0;

    for (const file of files) {
      const lines = fs.readFileSync(path.join(auditDir, file), 'utf8').split('\n').filter(Boolean);
      for (let i = 0; i < lines.length; i++) {
        let entry;
        try {
          entry = JSON.parse(lines[i]);
        } catch {
          return { valid: false, totalEntries, brokenAt: { file, line: i + 1, reason: 'Invalid JSON' } };
        }
        const { entryHash, ...core } = entry;
        if (core.prevHash !== expectedPrevHash) {
          return {
            valid: false,
            totalEntries,
            brokenAt: { file, seq: entry.seq, reason: 'Previous hash mismatch' }
          };
        }
        const computed = sha256(JSON.stringify(core));
        if (computed !== entryHash) {
          return {
            valid: false,
            totalEntries,
            brokenAt: { file, seq: entry.seq, reason: 'Entry hash tampered' }
          };
        }
        expectedPrevHash = entryHash;
        totalEntries++;
      }
    }
    return { valid: true, totalEntries, lastHash: expectedPrevHash };
  }

  createBackupZipBuffer() {
    const zip = new AdmZip();
    const excludeTop = new Set(['tmp', 'backups']);

    const addDir = (absDir, relPrefix) => {
      for (const entry of fs.readdirSync(absDir, { withFileTypes: true })) {
        if (!relPrefix && excludeTop.has(entry.name)) continue;
        const absChild = path.join(absDir, entry.name);
        const relChild = relPrefix ? `${relPrefix}/${entry.name}` : entry.name;
        if (entry.isDirectory()) {
          addDir(absChild, relChild);
        } else {
          zip.addFile(relChild, fs.readFileSync(absChild));
        }
      }
    };

    addDir(this.dataDir, '');
    return zip.toBuffer();
  }

  async restoreBackupZipBuffer(buffer) {
    return this.withLock('system:restore', async () => {
      const zip = new AdmZip(buffer);
      const entries = zip.getEntries();
      if (!entries.length) throw new Error('Backup ZIP is empty');

      const hasValidRoot = entries.some(
        (e) => e.entryName.startsWith('users/') || e.entryName.startsWith('masters/') || e.entryName.startsWith('contracts/')
      );
      if (!hasValidRoot) {
        throw new Error('Invalid backup archive structure');
      }

      // Clear restorable directories (preserve backups/ and tmp/)
      for (const item of fs.readdirSync(this.dataDir)) {
        if (item === 'backups' || item === 'tmp') continue;
        fs.rmSync(path.join(this.dataDir, item), { recursive: true, force: true });
      }
      this.ensureStructure();

      for (const entry of entries) {
        if (entry.isDirectory) continue;
        const cleanRel = entry.entryName.replace(/^\/+/, '');
        if (cleanRel.includes('..')) continue;
        const dest = this.safePath(cleanRel);
        this.atomicWriteFileSync(dest, entry.getData());
      }
      return { restoredFiles: entries.filter((e) => !e.isDirectory).length };
    });
  }
}

module.exports = {
  FileStorage,
  ConflictError
};
