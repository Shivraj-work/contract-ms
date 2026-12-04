const express = require('express');
const multer = require('multer');
const { hashPassword, validatePasswordComplexity, generateId } = require('../utils/crypto');
const { ROLES, canViewAudit } = require('../services/permissions');

function createAdminRouter({ storage, searchIndex, notifications, auth }) {
  const router = express.Router();
  const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 50 * 1024 * 1024 } });

  // Users & Offboarding Reassignment (AD-01, UA-08, BR-14)
  router.get('/users', auth.requireAuth, (req, res) => {
    const users = storage.listJsonDirSync('users').map(({ passwordHash, ...u }) => u);
    return res.json({ users });
  });

  router.post('/users', auth.requireRoles('Admin'), async (req, res) => {
    try {
      const b = req.body || {};
      if (!b.name || !b.email || !b.password || !ROLES.includes(b.role)) {
        return res.status(400).json({ error: 'Name, email, password, and valid role are required.' });
      }
      const pwErr = validatePasswordComplexity(b.password);
      if (pwErr) return res.status(400).json({ error: pwErr });

      const existing = storage.listJsonDirSync('users').find((u) => u.email.toLowerCase() === String(b.email).trim().toLowerCase());
      if (existing) return res.status(409).json({ error: 'A user with this email already exists.' });

      const id = generateId('usr');
      const user = await storage.writeJson(`users/${id}.json`, {
        id,
        name: String(b.name).trim(),
        email: String(b.email).trim().toLowerCase(),
        passwordHash: hashPassword(b.password),
        role: b.role,
        department: b.department || 'Operations',
        entity: b.entity || 'Apex Technologies Pvt Ltd',
        status: 'Active',
        failedLoginAttempts: 0,
        lockedUntil: null,
        createdAt: new Date().toISOString()
      });
      await storage.appendAuditEntry({
        userId: req.user.id,
        userEmail: req.user.email,
        action: 'USER_CREATED',
        recordType: 'User',
        recordId: id,
        after: { email: user.email, role: user.role }
      });
      const { passwordHash, ...safe } = user;
      return res.status(201).json({ user: safe });
    } catch (err) {
      return res.status(500).json({ error: err.message });
    }
  });

  router.patch('/users/:id', auth.requireRoles('Admin'), async (req, res) => {
    try {
      const id = req.params.id;
      const rel = `users/${id}.json`;
      const existing = storage.readJsonSync(rel, null);
      if (!existing) return res.status(404).json({ error: 'User not found.' });

      const b = req.body || {};
      const nextStatus = b.status || existing.status;

      // Offboarding check (UA-08, BR-14)
      let reassignedContracts = 0;
      let reassignedApprovals = 0;

      if (existing.status === 'Active' && nextStatus === 'Deactivated') {
        if (id === req.user.id) {
          return res.status(400).json({ error: 'You cannot deactivate your own Admin account.' });
        }
        const reassignToUserId = b.reassignToUserId;
        if (!reassignToUserId || reassignToUserId === id) {
          return res.status(400).json({
            error: 'Deactivating a user requires selecting a replacement user (reassignToUserId) per BR-14.'
          });
        }
        const targetUser = storage.readJsonSync(`users/${reassignToUserId}.json`, null);
        if (!targetUser || targetUser.status !== 'Active') {
          return res.status(400).json({ error: 'Replacement user must be an Active user.' });
        }

        const contractIds = storage.listSubdirsSync('contracts');
        for (const cid of contractIds) {
          const cRel = `contracts/${cid}/contract.json`;
          const c = storage.readJsonSync(cRel, null);
          if (c && !c.archived && c.ownerId === id) {
            const savedC = await storage.writeJson(cRel, {
              ...c,
              ownerId: targetUser.id,
              updatedAt: new Date().toISOString()
            });
            await searchIndex.indexContract(savedC);
            reassignedContracts++;
          }

          const apRel = `contracts/${cid}/approvals.json`;
          const ap = storage.readJsonSync(apRel, null);
          if (ap && ap.activeRun && Array.isArray(ap.activeRun.steps)) {
            let apChanged = false;
            for (const step of ap.activeRun.steps) {
              if ((step.status === 'pending' || step.status === 'waiting') && step.approverId === id) {
                step.approverId = targetUser.id;
                step.approverName = targetUser.name;
                step.approverEmail = targetUser.email;
                step.reassignedFrom = id;
                apChanged = true;
                reassignedApprovals++;
              }
            }
            if (apChanged) {
              await storage.writeJson(apRel, ap);
            }
          }
        }
      }

      const updated = await storage.writeJson(rel, {
        ...existing,
        name: b.name || existing.name,
        role: b.role && ROLES.includes(b.role) ? b.role : existing.role,
        department: b.department || existing.department,
        entity: b.entity || existing.entity,
        status: nextStatus,
        lockedUntil: b.unlock ? null : existing.lockedUntil,
        failedLoginAttempts: b.unlock ? 0 : existing.failedLoginAttempts
      });

      await storage.appendAuditEntry({
        userId: req.user.id,
        userEmail: req.user.email,
        action: nextStatus === 'Deactivated' ? 'USER_DEACTIVATED_REASSIGNED' : 'USER_UPDATED',
        recordType: 'User',
        recordId: id,
        before: { role: existing.role, status: existing.status },
        after: { role: updated.role, status: updated.status, reassignedContracts, reassignedApprovals }
      });

      const { passwordHash, ...safe } = updated;
      return res.json({ user: safe, reassignedContracts, reassignedApprovals });
    } catch (err) {
      return res.status(500).json({ error: err.message });
    }
  });

  // Masters (AD-01, IC-03)
  router.get('/masters', auth.requireAuth, (req, res) => {
    return res.json({ masters: storage.readJsonSync('masters/catalog.json', {}) });
  });

  router.patch('/masters', auth.requireRoles('Admin', 'Legal'), async (req, res) => {
    const existing = storage.readJsonSync('masters/catalog.json', {});
    const updated = await storage.writeJson('masters/catalog.json', { ...existing, ...(req.body || {}) });
    return res.json({ masters: updated });
  });

  // System Settings (AD-06)
  router.get('/settings', auth.requireRoles('Admin'), (req, res) => {
    const s = storage.getSettings();
    const safeSmtp = { ...s.smtp, pass: s.smtp?.pass ? '********' : '' };
    return res.json({ settings: { ...s, smtp: safeSmtp } });
  });

  router.patch('/settings', auth.requireRoles('Admin'), async (req, res) => {
    const current = storage.getSettings();
    const b = req.body || {};
    const nextSmtp = b.smtp
      ? {
          ...current.smtp,
          ...b.smtp,
          pass: b.smtp.pass && b.smtp.pass !== '********' ? b.smtp.pass : current.smtp.pass
        }
      : current.smtp;

    const saved = await storage.saveSettings({
      ...current,
      ...b,
      smtp: nextSmtp
    });
    await storage.appendAuditEntry({
      userId: req.user.id,
      userEmail: req.user.email,
      action: 'SETTINGS_UPDATED',
      recordType: 'Settings',
      recordId: 'system'
    });
    return res.json({ settings: saved });
  });

  router.post('/settings/test-email', auth.requireRoles('Admin'), async (req, res) => {
    try {
      const to = req.body?.to || req.user.email;
      const result = await notifications.sendTestEmail(to);
      return res.json(result);
    } catch (err) {
      return res.status(400).json({ error: err.message });
    }
  });

  // Audit Log & Chain Verification (AD-02, NFR Audit)
  router.get('/audit', auth.requireAuth, (req, res) => {
    if (!canViewAudit(req.user)) return res.status(403).json({ error: 'Only Admin and Auditor can view global audit logs.' });
    const entries = storage.readAuditEntries({
      recordId: req.query.recordId || null,
      action: req.query.action || null,
      limit: Number(req.query.limit || 200)
    });
    return res.json({ entries });
  });

  router.get('/audit/verify', auth.requireAuth, (req, res) => {
    if (!canViewAudit(req.user)) return res.status(403).json({ error: 'Forbidden.' });
    return res.json({ verification: storage.verifyAuditChain() });
  });

  // Backup & Restore (AD-03)
  router.get('/admin/backup', auth.requireRoles('Admin'), async (req, res) => {
    const buf = storage.createBackupZipBuffer();
    await storage.appendAuditEntry({
      userId: req.user.id,
      userEmail: req.user.email,
      action: 'BACKUP_DOWNLOADED',
      recordType: 'System',
      recordId: 'backup'
    });
    const stamp = new Date().toISOString().slice(0, 10);
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="cms_backup_${stamp}.zip"`);
    return res.send(buf);
  });

  router.post('/admin/restore', auth.requireRoles('Admin'), upload.single('backupZip'), async (req, res) => {
    try {
      if (!req.file) return res.status(400).json({ error: 'backupZip file is required.' });
      const result = await storage.restoreBackupZipBuffer(req.file.buffer);
      searchIndex.rebuildSync();
      await storage.appendAuditEntry({
        userId: req.user.id,
        userEmail: req.user.email,
        action: 'BACKUP_RESTORED',
        recordType: 'System',
        recordId: 'restore',
        after: result
      });
      return res.json({ ok: true, ...result });
    } catch (err) {
      return res.status(400).json({ error: err.message });
    }
  });

  router.post('/admin/rebuild-index', auth.requireRoles('Admin'), (req, res) => {
    const count = searchIndex.rebuildSync();
    return res.json({ ok: true, indexedContracts: count });
  });

  return router;
}

module.exports = { createAdminRouter };
