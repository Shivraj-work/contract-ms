const path = require('path');
const express = require('express');
const multer = require('multer');
const AdmZip = require('adm-zip');
const { generateId, sha256 } = require('../utils/crypto');
const {
  sanitizeFilename,
  verifyMagicBytes,
  extractTextFromBuffer,
  isValidGSTIN,
  isValidPAN
} = require('../utils/validators');
const { canViewContract, canEditContract } = require('../services/permissions');
const { computeNoticeDeadline } = require('../services/lifecycleService');

function getPendingApproverIds(storage, contractId) {
  const ap = storage.readJsonSync(`contracts/${contractId}/approvals.json`, null);
  if (!ap || !ap.activeRun || !Array.isArray(ap.activeRun.steps)) return [];
  return ap.activeRun.steps.filter((s) => s.status === 'pending').map((s) => s.approverId);
}

function createContractRouter({ storage, searchIndex, notifications, workflowService, auth }) {
  const router = express.Router();

  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 50 * 1024 * 1024 }
  });

  function validateUploadedFile(file) {
    if (!file) return 'No file uploaded.';
    const settings = storage.getSettings();
    const maxBytes = Number(settings.maxUploadSizeMb || 25) * 1024 * 1024;
    if (file.size > maxBytes) {
      return `File exceeds max upload limit of ${settings.maxUploadSizeMb || 25} MB.`;
    }
    const ext = path.extname(file.originalname || '').toLowerCase();
    const allowed = settings.allowedExtensions || ['.pdf', '.docx', '.doc', '.txt', '.xlsx', '.csv', '.png', '.jpg', '.jpeg'];
    if (!allowed.includes(ext)) {
      return `File extension "${ext}" is not permitted.`;
    }
    if (!verifyMagicBytes(ext, file.buffer)) {
      return `File content does not match "${ext}" signature.`;
    }
    return null;
  }

  // List & Search contracts (RS-01..RS-03)
  router.get('/', auth.requireAuth, (req, res) => {
    const includeArchived =
      req.query.includeArchived === 'true' && (req.user.role === 'Admin' || req.user.role === 'Auditor');

    const matches = searchIndex.search({
      q: req.query.q || '',
      status: req.query.status || '',
      type: req.query.type || '',
      department: req.query.department || '',
      entity: req.query.entity || '',
      includeArchived
    });

    const filtered = [];
    for (const item of matches) {
      const full = storage.readJsonSync(`contracts/${item.id}/contract.json`, null);
      if (!full) continue;
      const pendingApprovers = getPendingApproverIds(storage, item.id);
      if (canViewContract(req.user, full, pendingApprovers)) {
        filtered.push(item);
      }
    }

    // Sort
    const sortBy = req.query.sortBy || 'updatedAt';
    const sortDir = req.query.sortDir === 'asc' ? 1 : -1;
    filtered.sort((a, b) => {
      if (sortBy === 'value') return (Number(a.value || 0) - Number(b.value || 0)) * sortDir;
      if (sortBy === 'endDate') return String(a.endDate || '9999').localeCompare(String(b.endDate || '9999')) * sortDir;
      return String(a[sortBy] || '').localeCompare(String(b[sortBy] || '')) * sortDir;
    });

    return res.json({ contracts: filtered, total: filtered.length });
  });

  // Create Contract / Intake Request (IN-01, IN-06, IN-07, RS-08)
  router.post('/', auth.requireAuth, async (req, res) => {
    try {
      if (!['Admin', 'Legal', 'Requester'].includes(req.user.role)) {
        return res.status(403).json({ error: 'Your role cannot create contract requests.' });
      }
      const b = req.body || {};
      const isDraft = b.isDraft === true || b.status === 'Draft';

      if (!b.title || !b.type) {
        return res.status(400).json({ error: 'Contract title and type are required.' });
      }

      // Optional inline counterparty validation
      let counterpartyId = b.counterpartyId || '';
      if (!counterpartyId && b.newCounterparty && b.newCounterparty.name) {
        const nc = b.newCounterparty;
        if (nc.gstin && !isValidGSTIN(nc.gstin)) {
          return res.status(400).json({ error: 'Invalid Indian GSTIN format.' });
        }
        if (nc.pan && !isValidPAN(nc.pan)) {
          return res.status(400).json({ error: 'Invalid Indian PAN format.' });
        }
        const cpId = generateId('cp');
        await storage.writeJson(`counterparties/${cpId}.json`, {
          id: cpId,
          name: String(nc.name).trim(),
          type: nc.type || 'Vendor',
          gstin: String(nc.gstin || '').trim().toUpperCase(),
          pan: String(nc.pan || '').trim().toUpperCase(),
          msmeFlag: Boolean(nc.msmeFlag),
          udyamNumber: String(nc.udyamNumber || '').trim().toUpperCase(),
          state: nc.state || '',
          country: nc.country || 'India',
          address: nc.address || '',
          contactName: nc.contactName || '',
          contactEmail: nc.contactEmail || '',
          status: 'Active',
          createdAt: new Date().toISOString()
        });
        counterpartyId = cpId;
      }

      // Check duplicate warning (IN-07)
      let duplicateWarning = null;
      if (counterpartyId) {
        const existing = searchIndex.search({ type: b.type }).filter(
          (c) =>
            c.counterpartyId === counterpartyId &&
            !['Expired', 'Terminated', 'Rejected', 'Cancelled'].includes(c.status)
        );
        if (existing.length > 0 && !b.confirmDuplicate) {
          duplicateWarning = {
            count: existing.length,
            matches: existing.slice(0, 3).map((m) => ({
              id: m.id,
              referenceId: m.referenceId,
              title: m.title,
              status: m.status
            }))
          };
        }
      }

      const id = generateId('cnt');
      const referenceId = await storage.nextContractRefId();
      const now = new Date().toISOString();
      const noticePeriodDays = Number(b.noticePeriodDays || 30);
      const noticeDeadlineDate = computeNoticeDeadline(b.endDate, noticePeriodDays);

      const contract = {
        id,
        referenceId,
        title: String(b.title).trim(),
        type: String(b.type).trim(),
        status: isDraft ? 'Draft' : 'Request Submitted',
        counterpartyId,
        parentContractId: b.parentContractId || null,
        relatedContractIds: Array.isArray(b.relatedContractIds) ? b.relatedContractIds : [],
        value: Number(b.value || 0),
        currency: b.currency || 'INR',
        startDate: b.startDate || '',
        endDate: b.endDate || '',
        renewalType: b.renewalType || 'Fixed',
        renewalTermMonths: Number(b.renewalTermMonths || 0),
        noticePeriodDays,
        noticeDeadlineDate,
        urgency: b.urgency || 'Normal',
        department: b.department || req.user.department || 'Operations',
        entity: b.entity || req.user.entity || 'Apex Technologies Pvt Ltd',
        requesterId: req.user.id,
        ownerId: b.ownerId || (req.user.role === 'Legal' ? req.user.id : 'usr_legal'),
        confidentiality: b.confidentiality || 'Standard',
        confidentialUsers: Array.isArray(b.confidentialUsers) ? b.confidentialUsers : [],
        governingLaw: b.governingLaw || 'Laws of India',
        jurisdiction: b.jurisdiction || '',
        arbitrationSeat: b.arbitrationSeat || '',
        stampApplicable: b.stampApplicable || 'Applicable',
        stampDetails: null,
        stampExemptionReason: '',
        personalDataFlag: Boolean(b.personalDataFlag),
        dpaAttached: Boolean(b.dpaAttached),
        description: String(b.description || ''),
        finalVersionId: null,
        signedVersionId: null,
        archived: false,
        legalHold: false,
        createdAt: now,
        updatedAt: now
      };

      const saved = await storage.writeJson(`contracts/${id}/contract.json`, contract);
      await storage.writeJson(`contracts/${id}/versions.json`, []);
      await storage.writeJson(`contracts/${id}/comments.json`, []);
      await storage.writeJson(`contracts/${id}/approvals.json`, { activeRun: null, history: [] });
      await storage.writeJson(`contracts/${id}/obligations.json`, []);
      await searchIndex.indexContract(saved);

      await storage.appendAuditEntry({
        userId: req.user.id,
        userEmail: req.user.email,
        action: isDraft ? 'CONTRACT_DRAFT_CREATED' : 'CONTRACT_REQUEST_SUBMITTED',
        recordType: 'Contract',
        recordId: id,
        after: { referenceId, status: saved.status, value: saved.value }
      });

      if (!isDraft && saved.ownerId && saved.ownerId !== req.user.id) {
        await notifications.notifyUser({
          userId: saved.ownerId,
          eventType: 'new_request',
          title: `New contract request: ${referenceId}`,
          message: `${req.user.name} submitted "${saved.title}" (${saved.currency} ${saved.value}).`,
          link: `#/contracts/${id}`
        });
      }

      return res.status(201).json({ contract: saved, duplicateWarning });
    } catch (err) {
      return res.status(err.status || 500).json({ error: err.message });
    }
  });

  // Get full contract workspace
  router.get('/:id', auth.requireAuth, async (req, res) => {
    const id = req.params.id;
    const contract = storage.readJsonSync(`contracts/${id}/contract.json`, null);
    if (!contract) return res.status(404).json({ error: 'Contract not found.' });

    const pendingApprovers = getPendingApproverIds(storage, id);
    if (!canViewContract(req.user, contract, pendingApprovers)) {
      return res.status(403).json({ error: 'Access denied to this contract.' });
    }

    if (contract.confidentiality === 'Confidential') {
      await storage.appendAuditEntry({
        userId: req.user.id,
        userEmail: req.user.email,
        action: 'CONFIDENTIAL_CONTRACT_VIEWED',
        recordType: 'Contract',
        recordId: id
      });
    }

    const counterparties = storage.listJsonDirSync('counterparties');
    const counterparty = counterparties.find((c) => c.id === contract.counterpartyId) || null;
    const versions = storage.readJsonSync(`contracts/${id}/versions.json`, []);
    const comments = storage.readJsonSync(`contracts/${id}/comments.json`, []);
    const approvals = storage.readJsonSync(`contracts/${id}/approvals.json`, { activeRun: null, history: [] });
    const obligations = storage.readJsonSync(`contracts/${id}/obligations.json`, []);
    const users = storage.listJsonDirSync('users').map(({ passwordHash, ...u }) => u);
    const auditEntries = storage.readAuditEntries({ recordId: id, limit: 100 });

    const relatedIds = new Set([
      ...(contract.relatedContractIds || []),
      ...(contract.parentContractId ? [contract.parentContractId] : [])
    ]);
    const relatedContracts = [];
    for (const rid of relatedIds) {
      const rc = storage.readJsonSync(`contracts/${rid}/contract.json`, null);
      if (rc && canViewContract(req.user, rc)) {
        relatedContracts.push({ id: rc.id, referenceId: rc.referenceId, title: rc.title, status: rc.status, type: rc.type });
      }
    }

    return res.json({
      contract,
      counterparty,
      versions,
      comments,
      approvals,
      obligations,
      relatedContracts,
      users,
      auditEntries
    });
  });

  // Update metadata with optimistic concurrency & approval invalidation (AP-09, BR-10)
  router.patch('/:id', auth.requireAuth, async (req, res) => {
    try {
      const id = req.params.id;
      const rel = `contracts/${id}/contract.json`;
      const existing = storage.readJsonSync(rel, null);
      if (!existing) return res.status(404).json({ error: 'Contract not found.' });
      if (!canEditContract(req.user, existing)) {
        return res.status(403).json({ error: 'You do not have permission to edit this contract.' });
      }

      const b = req.body || {};
      const expectedVersion = b.expectedVersion !== undefined ? Number(b.expectedVersion) : null;

      const commercialChanged =
        (b.value !== undefined && Number(b.value) !== Number(existing.value)) ||
        (b.startDate !== undefined && b.startDate !== existing.startDate) ||
        (b.endDate !== undefined && b.endDate !== existing.endDate) ||
        (b.counterpartyId !== undefined && b.counterpartyId !== existing.counterpartyId);

      const allowedFields = [
        'title', 'type', 'counterpartyId', 'value', 'currency', 'startDate', 'endDate',
        'renewalType', 'renewalTermMonths', 'noticePeriodDays', 'department', 'entity',
        'ownerId', 'confidentiality', 'confidentialUsers', 'governingLaw', 'jurisdiction',
        'arbitrationSeat', 'stampApplicable', 'personalDataFlag', 'dpaAttached', 'description',
        'relatedContractIds', 'legacyNeedsReview'
      ];

      const updated = { ...existing, updatedAt: new Date().toISOString() };
      for (const f of allowedFields) {
        if (b[f] !== undefined) updated[f] = b[f];
      }
      if (b.value !== undefined) updated.value = Number(b.value);
      updated.noticeDeadlineDate = computeNoticeDeadline(updated.endDate, updated.noticePeriodDays);

      let approvalsInvalidated = false;
      if (commercialChanged && (existing.status === 'In Approval' || existing.status === 'Approved')) {
        await workflowService.invalidateApprovals(existing, req.user, 'Commercial terms modified after approval start');
        updated.status = 'In Review and Negotiation';
        approvalsInvalidated = true;
      }

      const saved = await storage.writeJson(rel, updated, expectedVersion);
      await searchIndex.indexContract(saved);
      await storage.appendAuditEntry({
        userId: req.user.id,
        userEmail: req.user.email,
        action: approvalsInvalidated ? 'CONTRACT_EDITED_APPROVALS_INVALIDATED' : 'CONTRACT_UPDATED',
        recordType: 'Contract',
        recordId: id,
        before: { value: existing.value, endDate: existing.endDate, status: existing.status },
        after: { value: saved.value, endDate: saved.endDate, status: saved.status }
      });

      return res.json({ contract: saved, approvalsInvalidated });
    } catch (err) {
      return res.status(err.status || 500).json({ error: err.message });
    }
  });

  // Submit Draft -> Request Submitted
  router.post('/:id/submit', auth.requireAuth, async (req, res) => {
    try {
      const rel = `contracts/${req.params.id}/contract.json`;
      const existing = storage.readJsonSync(rel, null);
      if (!existing) return res.status(404).json({ error: 'Contract not found.' });
      if (existing.status !== 'Draft') {
        return res.status(400).json({ error: 'Only Draft requests can be submitted.' });
      }
      if (existing.requesterId !== req.user.id && req.user.role !== 'Legal' && req.user.role !== 'Admin') {
        return res.status(403).json({ error: 'Forbidden.' });
      }
      const saved = await storage.writeJson(rel, {
        ...existing,
        status: 'Request Submitted',
        updatedAt: new Date().toISOString()
      });
      await searchIndex.indexContract(saved);
      await storage.appendAuditEntry({
        userId: req.user.id,
        userEmail: req.user.email,
        action: 'CONTRACT_SUBMITTED',
        recordType: 'Contract',
        recordId: saved.id,
        before: { status: 'Draft' },
        after: { status: 'Request Submitted' }
      });
      return res.json({ contract: saved });
    } catch (err) {
      return res.status(err.status || 500).json({ error: err.message });
    }
  });

  // Transition Request Submitted / In Drafting -> In Drafting / In Review and Negotiation
  router.post('/:id/advance-stage', auth.requireAuth, async (req, res) => {
    try {
      if (!['Legal', 'Admin'].includes(req.user.role)) {
        return res.status(403).json({ error: 'Only Legal or Admin can advance drafting stages.' });
      }
      const targetStatus = req.body?.status;
      if (!['In Drafting', 'In Review and Negotiation'].includes(targetStatus)) {
        return res.status(400).json({ error: 'Invalid target drafting status.' });
      }
      const rel = `contracts/${req.params.id}/contract.json`;
      const existing = storage.readJsonSync(rel, null);
      if (!existing) return res.status(404).json({ error: 'Contract not found.' });
      const saved = await storage.writeJson(rel, {
        ...existing,
        status: targetStatus,
        updatedAt: new Date().toISOString()
      });
      await searchIndex.indexContract(saved);
      await storage.appendAuditEntry({
        userId: req.user.id,
        userEmail: req.user.email,
        action: 'STATUS_CHANGED',
        recordType: 'Contract',
        recordId: saved.id,
        before: { status: existing.status },
        after: { status: targetStatus }
      });
      return res.json({ contract: saved });
    } catch (err) {
      return res.status(err.status || 500).json({ error: err.message });
    }
  });

  // Cancel / Withdraw request (IN-08)
  router.post('/:id/cancel', auth.requireAuth, async (req, res) => {
    try {
      const reason = String(req.body?.reason || '').trim();
      if (!reason) return res.status(400).json({ error: 'Cancellation reason is mandatory.' });
      const rel = `contracts/${req.params.id}/contract.json`;
      const existing = storage.readJsonSync(rel, null);
      if (!existing) return res.status(404).json({ error: 'Contract not found.' });
      if (!['Draft', 'Request Submitted', 'In Drafting', 'In Review and Negotiation'].includes(existing.status)) {
        return res.status(400).json({ error: `Cannot cancel a contract in status "${existing.status}".` });
      }
      if (existing.requesterId !== req.user.id && req.user.role !== 'Legal' && req.user.role !== 'Admin') {
        return res.status(403).json({ error: 'Forbidden.' });
      }
      const saved = await storage.writeJson(rel, {
        ...existing,
        status: 'Cancelled',
        cancellationReason: reason,
        updatedAt: new Date().toISOString()
      });
      await searchIndex.indexContract(saved);
      await storage.appendAuditEntry({
        userId: req.user.id,
        userEmail: req.user.email,
        action: 'CONTRACT_CANCELLED',
        recordType: 'Contract',
        recordId: saved.id,
        before: { status: existing.status },
        after: { status: 'Cancelled', reason }
      });
      return res.json({ contract: saved });
    } catch (err) {
      return res.status(err.status || 500).json({ error: err.message });
    }
  });

  // Upload Draft / Version (DN-01, DN-02, DN-08, AP-09)
  router.post('/:id/versions', auth.requireAuth, upload.single('file'), async (req, res) => {
    try {
      const id = req.params.id;
      const rel = `contracts/${id}/contract.json`;
      const existing = storage.readJsonSync(rel, null);
      if (!existing) return res.status(404).json({ error: 'Contract not found.' });
      if (!canEditContract(req.user, existing)) {
        return res.status(403).json({ error: 'Permission denied to upload versions.' });
      }

      const fileErr = validateUploadedFile(req.file);
      if (fileErr) return res.status(400).json({ error: fileErr });

      const cleanName = sanitizeFilename(req.file.originalname);
      const ext = path.extname(cleanName).toLowerCase();
      const versionsRel = `contracts/${id}/versions.json`;
      const versions = storage.readJsonSync(versionsRel, []);
      const versionNumber = versions.length + 1;
      const verId = generateId('ver');
      const storedPath = `contracts/${id}/versions/${verId}_${cleanName}`;
      await storage.writeBinaryFile(storedPath, req.file.buffer);

      const { text, ocrPending } = extractTextFromBuffer(ext, req.file.buffer);
      let extractedTextPath = '';
      if (text) {
        extractedTextPath = `contracts/${id}/versions/${verId}.extracted.txt`;
        await storage.writeBinaryFile(extractedTextPath, Buffer.from(text, 'utf8'));
      }

      const stage = req.body?.stage || 'Draft';
      const newVersion = {
        id: verId,
        versionNumber,
        stage,
        filename: cleanName,
        storedPath,
        extractedTextPath,
        mimeType: req.file.mimetype || 'application/octet-stream',
        sizeBytes: req.file.size,
        sha256: sha256(req.file.buffer),
        ocrPending,
        locked: false,
        uploadedBy: req.user.id,
        uploadedByName: req.user.name,
        changeNote: String(req.body?.changeNote || `Uploaded version ${versionNumber}`),
        uploadedAt: new Date().toISOString()
      };

      const nextVersions = [...versions, newVersion];
      await storage.writeJson(versionsRel, nextVersions);

      let updatedContract = { ...existing, updatedAt: new Date().toISOString() };
      if (existing.status === 'Request Submitted') {
        updatedContract.status = 'In Drafting';
      }
      let approvalsInvalidated = false;
      if (existing.status === 'In Approval' || existing.status === 'Approved') {
        await workflowService.invalidateApprovals(existing, req.user, 'New document version uploaded');
        updatedContract.status = 'In Review and Negotiation';
        updatedContract.finalVersionId = null;
        approvalsInvalidated = true;
      }

      const savedContract = await storage.writeJson(rel, updatedContract);
      await searchIndex.indexContract(savedContract);
      await storage.appendAuditEntry({
        userId: req.user.id,
        userEmail: req.user.email,
        action: 'VERSION_UPLOADED',
        recordType: 'Contract',
        recordId: id,
        after: { versionNumber, filename: cleanName, stage, sha256: newVersion.sha256, approvalsInvalidated }
      });

      return res.status(201).json({ version: newVersion, contract: savedContract, approvalsInvalidated });
    } catch (err) {
      return res.status(err.status || 500).json({ error: err.message });
    }
  });

  // Lock version as Final for Approval (DN-09, BR-11)
  router.post('/:id/versions/:versionId/lock', auth.requireAuth, async (req, res) => {
    try {
      if (!['Legal', 'Admin'].includes(req.user.role)) {
        return res.status(403).json({ error: 'Only Legal or Admin can lock the final version.' });
      }
      const id = req.params.id;
      const contract = storage.readJsonSync(`contracts/${id}/contract.json`, null);
      if (!contract) return res.status(404).json({ error: 'Contract not found.' });

      const versionsRel = `contracts/${id}/versions.json`;
      const versions = storage.readJsonSync(versionsRel, []);
      const target = versions.find((v) => v.id === req.params.versionId);
      if (!target) return res.status(404).json({ error: 'Version not found.' });

      const updatedVersions = versions.map((v) =>
        v.id === target.id
          ? { ...v, locked: true, stage: 'Final for Approval' }
          : { ...v, locked: false }
      );
      await storage.writeJson(versionsRel, updatedVersions);

      const savedContract = await storage.writeJson(`contracts/${id}/contract.json`, {
        ...contract,
        finalVersionId: target.id,
        updatedAt: new Date().toISOString()
      });

      await storage.appendAuditEntry({
        userId: req.user.id,
        userEmail: req.user.email,
        action: 'VERSION_LOCKED_FINAL',
        recordType: 'Contract',
        recordId: id,
        after: { versionId: target.id, versionNumber: target.versionNumber }
      });

      return res.json({ contract: savedContract, versions: updatedVersions });
    } catch (err) {
      return res.status(err.status || 500).json({ error: err.message });
    }
  });

  // Authenticated file download (never direct path!)
  router.get('/:id/versions/:versionId/download', auth.requireAuth, async (req, res) => {
    const id = req.params.id;
    const contract = storage.readJsonSync(`contracts/${id}/contract.json`, null);
    if (!contract) return res.status(404).json({ error: 'Contract not found.' });

    const pendingApprovers = getPendingApproverIds(storage, id);
    if (!canViewContract(req.user, contract, pendingApprovers)) {
      return res.status(403).json({ error: 'Access denied.' });
    }

    const versions = storage.readJsonSync(`contracts/${id}/versions.json`, []);
    const ver = versions.find((v) => v.id === req.params.versionId);
    if (!ver) return res.status(404).json({ error: 'Version not found.' });

    const buf = await storage.readFileBuffer(ver.storedPath);
    if (!buf) return res.status(404).json({ error: 'Document binary missing on disk.' });

    if (contract.confidentiality === 'Confidential') {
      await storage.appendAuditEntry({
        userId: req.user.id,
        userEmail: req.user.email,
        action: 'CONFIDENTIAL_FILE_DOWNLOADED',
        recordType: 'Version',
        recordId: ver.id,
        after: { contractId: id, filename: ver.filename }
      });
    }

    res.setHeader('Content-Type', ver.mimeType || 'application/octet-stream');
    res.setHeader('Content-Disposition', `attachment; filename="${sanitizeFilename(ver.filename)}"`);
    return res.send(buf);
  });

  // Compare two versions text diff (DN-04)
  router.get('/:id/versions/diff', auth.requireAuth, async (req, res) => {
    const id = req.params.id;
    const contract = storage.readJsonSync(`contracts/${id}/contract.json`, null);
    if (!contract) return res.status(404).json({ error: 'Contract not found.' });
    if (!canViewContract(req.user, contract, getPendingApproverIds(storage, id))) {
      return res.status(403).json({ error: 'Access denied.' });
    }
    const versions = storage.readJsonSync(`contracts/${id}/versions.json`, []);
    const v1 = versions.find((v) => v.id === req.query.v1);
    const v2 = versions.find((v) => v.id === req.query.v2);
    if (!v1 || !v2) return res.status(400).json({ error: 'Two valid version IDs (v1, v2) are required.' });

    const readText = async (v) => {
      if (v.extractedTextPath) {
        const b = await storage.readFileBuffer(v.extractedTextPath);
        if (b) return b.toString('utf8');
      }
      return '';
    };

    const lines1 = (await readText(v1)).split(/\r?\n/);
    const lines2 = (await readText(v2)).split(/\r?\n/);
    const set1 = new Set(lines1);
    const set2 = new Set(lines2);
    const removed = lines1.filter((l) => l.trim() && !set2.has(l));
    const added = lines2.filter((l) => l.trim() && !set1.has(l));

    return res.json({
      v1: { id: v1.id, versionNumber: v1.versionNumber, filename: v1.filename },
      v2: { id: v2.id, versionNumber: v2.versionNumber, filename: v2.filename },
      removed,
      added
    });
  });

  // Add comment (DN-03)
  router.post('/:id/comments', auth.requireAuth, async (req, res) => {
    try {
      const id = req.params.id;
      const contract = storage.readJsonSync(`contracts/${id}/contract.json`, null);
      if (!contract) return res.status(404).json({ error: 'Contract not found.' });
      if (!canViewContract(req.user, contract, getPendingApproverIds(storage, id))) {
        return res.status(403).json({ error: 'Access denied.' });
      }
      const text = String(req.body?.text || '').trim();
      if (!text) return res.status(400).json({ error: 'Comment text is required.' });

      const commentsRel = `contracts/${id}/comments.json`;
      const comments = storage.readJsonSync(commentsRel, []);
      const comment = {
        id: generateId('cmt'),
        authorId: req.user.id,
        authorName: req.user.name,
        authorRole: req.user.role,
        text,
        isExternal: Boolean(req.body?.isExternal),
        createdAt: new Date().toISOString()
      };
      const updated = [comment, ...comments];
      await storage.writeJson(commentsRel, updated);
      return res.status(201).json({ comment, comments: updated });
    } catch (err) {
      return res.status(500).json({ error: err.message });
    }
  });

  // Submit for Approval
  router.post('/:id/submit-approval', auth.requireAuth, async (req, res) => {
    try {
      const id = req.params.id;
      const rel = `contracts/${id}/contract.json`;
      const contract = storage.readJsonSync(rel, null);
      if (!contract) return res.status(404).json({ error: 'Contract not found.' });
      if (!['Legal', 'Admin'].includes(req.user.role)) {
        return res.status(403).json({ error: 'Only Legal or Admin can submit a contract for approval.' });
      }
      if (!['In Drafting', 'In Review and Negotiation', 'Rejected'].includes(contract.status)) {
        return res.status(400).json({ error: `Cannot submit for approval from status "${contract.status}".` });
      }

      const run = await workflowService.startApproval(contract, req.user);
      const saved = await storage.writeJson(rel, {
        ...contract,
        status: 'In Approval',
        updatedAt: new Date().toISOString()
      });
      await searchIndex.indexContract(saved);
      await storage.appendAuditEntry({
        userId: req.user.id,
        userEmail: req.user.email,
        action: 'SUBMITTED_FOR_APPROVAL',
        recordType: 'Contract',
        recordId: id,
        before: { status: contract.status },
        after: { status: 'In Approval', ruleName: run.ruleName }
      });

      return res.json({ contract: saved, activeRun: run });
    } catch (err) {
      return res.status(err.status || 500).json({ error: err.message });
    }
  });

  // Decide approval step
  router.post('/:id/approvals/:stepId/decide', auth.requireAuth, async (req, res) => {
    try {
      const id = req.params.id;
      const rel = `contracts/${id}/contract.json`;
      const contract = storage.readJsonSync(rel, null);
      if (!contract) return res.status(404).json({ error: 'Contract not found.' });
      if (contract.status !== 'In Approval') {
        return res.status(400).json({ error: 'Contract is not currently In Approval.' });
      }

      const { decision, comment } = req.body || {};
      const { run, newContractStatus } = await workflowService.decideStep({
        contract,
        stepId: req.params.stepId,
        decision,
        comment,
        actor: req.user
      });

      let saved = contract;
      if (newContractStatus !== contract.status) {
        saved = await storage.writeJson(rel, {
          ...contract,
          status: newContractStatus,
          updatedAt: new Date().toISOString()
        });
        await searchIndex.indexContract(saved);
      }

      await storage.appendAuditEntry({
        userId: req.user.id,
        userEmail: req.user.email,
        action: `APPROVAL_${String(decision).toUpperCase()}`,
        recordType: 'Contract',
        recordId: id,
        before: { status: contract.status },
        after: { status: saved.status, comment }
      });

      return res.json({ contract: saved, run });
    } catch (err) {
      return res.status(err.status || 500).json({ error: err.message });
    }
  });

  // Send for Signature (BR-11)
  router.post('/:id/send-for-signature', auth.requireAuth, async (req, res) => {
    try {
      if (!['Legal', 'Admin'].includes(req.user.role)) {
        return res.status(403).json({ error: 'Only Legal or Admin can send for signature.' });
      }
      const rel = `contracts/${req.params.id}/contract.json`;
      const contract = storage.readJsonSync(rel, null);
      if (!contract) return res.status(404).json({ error: 'Contract not found.' });
      if (contract.status !== 'Approved') {
        return res.status(400).json({ error: 'Contract must be Approved before sending for signature.' });
      }
      if (!contract.finalVersionId) {
        return res.status(400).json({ error: 'Final approved version must be locked (BR-11).' });
      }

      const saved = await storage.writeJson(rel, {
        ...contract,
        status: 'Sent for Signature',
        sentForSignatureAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      });
      await searchIndex.indexContract(saved);
      await storage.appendAuditEntry({
        userId: req.user.id,
        userEmail: req.user.email,
        action: 'SENT_FOR_SIGNATURE',
        recordType: 'Contract',
        recordId: saved.id,
        before: { status: 'Approved' },
        after: { status: 'Sent for Signature' }
      });
      return res.json({ contract: saved });
    } catch (err) {
      return res.status(err.status || 500).json({ error: err.message });
    }
  });

  // Execute Contract (SG-01, SG-02, SG-06, SG-07, BR-03, BR-12)
  router.post('/:id/execute', auth.requireAuth, upload.single('signedFile'), async (req, res) => {
    try {
      if (!['Legal', 'Admin'].includes(req.user.role)) {
        return res.status(403).json({ error: 'Only Legal or Admin can mark a contract Executed.' });
      }
      const id = req.params.id;
      const rel = `contracts/${id}/contract.json`;
      const contract = storage.readJsonSync(rel, null);
      if (!contract) return res.status(404).json({ error: 'Contract not found.' });
      if (!['Approved', 'Sent for Signature'].includes(contract.status)) {
        return res.status(400).json({ error: `Contract must be Approved or Sent for Signature before execution.` });
      }

      const b = req.body || {};
      if (!b.executionDate || !b.internalSignatory || !b.counterpartySignatory) {
        return res.status(400).json({
          error: 'Execution date, internal signatory, and counterparty signatory are required (SG-06).'
        });
      }

      // Signed copy mandatory (BR-03)
      let signedVersionId = b.existingSignedVersionId || '';
      if (req.file) {
        const fileErr = validateUploadedFile(req.file);
        if (fileErr) return res.status(400).json({ error: fileErr });

        const cleanName = sanitizeFilename(req.file.originalname);
        const ext = path.extname(cleanName).toLowerCase();
        const versionsRel = `contracts/${id}/versions.json`;
        const versions = storage.readJsonSync(versionsRel, []);
        const verId = generateId('ver');
        const storedPath = `contracts/${id}/versions/${verId}_${cleanName}`;
        await storage.writeBinaryFile(storedPath, req.file.buffer);
        const { text, ocrPending } = extractTextFromBuffer(ext, req.file.buffer);
        let extractedTextPath = '';
        if (text) {
          extractedTextPath = `contracts/${id}/versions/${verId}.extracted.txt`;
          await storage.writeBinaryFile(extractedTextPath, Buffer.from(text, 'utf8'));
        }
        const signedVer = {
          id: verId,
          versionNumber: versions.length + 1,
          stage: 'Executed',
          filename: cleanName,
          storedPath,
          extractedTextPath,
          mimeType: req.file.mimetype || 'application/octet-stream',
          sizeBytes: req.file.size,
          sha256: sha256(req.file.buffer),
          ocrPending,
          locked: true,
          uploadedBy: req.user.id,
          uploadedByName: req.user.name,
          changeNote: 'Final executed signed copy',
          uploadedAt: new Date().toISOString()
        };
        await storage.writeJson(versionsRel, [...versions, signedVer]);
        signedVersionId = verId;
      }

      if (!signedVersionId) {
        return res.status(400).json({
          error: 'Cannot mark Executed without an uploaded signed copy (BR-03).'
        });
      }

      // Stamp duty validation (SG-07, BR-12)
      const stampApplicable = b.stampApplicable || 'Applicable';
      let stampDetails = null;
      let stampExemptionReason = '';
      if (stampApplicable === 'Applicable') {
        if (!b.stampState || !b.stampAmount || !b.stampCertificateNumber) {
          return res.status(400).json({
            error: 'Stamp state, stamp amount, and e-stamp certificate number are mandatory when stamp duty is Applicable (BR-12).'
          });
        }
        stampDetails = {
          state: String(b.stampState).trim(),
          amount: Number(b.stampAmount),
          certificateNumber: String(b.stampCertificateNumber).trim(),
          stampDate: b.stampDate || b.executionDate
        };
      } else {
        stampExemptionReason = String(b.stampExemptionReason || '').trim();
        if (!stampExemptionReason) {
          return res.status(400).json({
            error: 'Stamp exemption reason is mandatory when stamp duty is Exempt or Not Applicable (BR-12).'
          });
        }
      }

      const saved = await storage.writeJson(rel, {
        ...contract,
        status: 'Executed (Active)',
        executionDate: b.executionDate,
        effectiveDate: b.effectiveDate || contract.startDate || b.executionDate,
        internalSignatory: String(b.internalSignatory).trim(),
        counterpartySignatory: String(b.counterpartySignatory).trim(),
        signingMode: b.signingMode || 'Wet-ink/Scan',
        signedVersionId,
        stampApplicable,
        stampDetails,
        stampExemptionReason,
        updatedAt: new Date().toISOString()
      });

      await searchIndex.indexContract(saved);
      await storage.appendAuditEntry({
        userId: req.user.id,
        userEmail: req.user.email,
        action: 'CONTRACT_EXECUTED',
        recordType: 'Contract',
        recordId: id,
        before: { status: contract.status },
        after: { status: saved.status, signedVersionId, stampApplicable }
      });

      if (saved.requesterId && saved.requesterId !== req.user.id) {
        await notifications.notifyUser({
          userId: saved.requesterId,
          eventType: 'contract_executed',
          title: `Executed: ${saved.referenceId}`,
          message: `${saved.title} is now Executed (Active).`,
          link: `#/contracts/${id}`
        });
      }

      return res.json({ contract: saved });
    } catch (err) {
      return res.status(err.status || 500).json({ error: err.message });
    }
  });

  // Renew Contract (PS-03, PS-07, BR-13)
  router.post('/:id/renew', auth.requireAuth, async (req, res) => {
    try {
      if (!['Legal', 'Admin'].includes(req.user.role)) {
        return res.status(403).json({ error: 'Only Legal or Admin can process renewals.' });
      }
      const id = req.params.id;
      const rel = `contracts/${id}/contract.json`;
      const existing = storage.readJsonSync(rel, null);
      if (!existing) return res.status(404).json({ error: 'Contract not found.' });
      if (!['Executed (Active)', 'Expiring', 'Expired'].includes(existing.status)) {
        return res.status(400).json({ error: 'Only active, expiring or expired contracts can be renewed.' });
      }

      const { newStartDate, newEndDate, newValue, notes } = req.body || {};
      if (!newEndDate) return res.status(400).json({ error: 'New end date is required.' });

      const newId = generateId('cnt');
      const newRef = await storage.nextContractRefId();
      const now = new Date().toISOString();
      const start = newStartDate || existing.endDate || now.slice(0, 10);

      const renewedChild = {
        ...existing,
        id: newId,
        referenceId: newRef,
        title: `${existing.title} (Renewal)`,
        status: 'In Review and Negotiation',
        parentContractId: existing.id,
        relatedContractIds: [existing.id],
        value: newValue !== undefined ? Number(newValue) : existing.value,
        startDate: start,
        endDate: newEndDate,
        noticeDeadlineDate: computeNoticeDeadline(newEndDate, existing.noticePeriodDays),
        finalVersionId: null,
        signedVersionId: null,
        executionDate: '',
        alertsSent: [],
        description: notes ? `${existing.description}\nRenewal note: ${notes}` : existing.description,
        recordVersion: 0,
        createdAt: now,
        updatedAt: now
      };

      const savedChild = await storage.writeJson(`contracts/${newId}/contract.json`, renewedChild);
      await storage.writeJson(`contracts/${newId}/versions.json`, []);
      await storage.writeJson(`contracts/${newId}/comments.json`, []);
      await storage.writeJson(`contracts/${newId}/approvals.json`, { activeRun: null, history: [] });
      await storage.writeJson(`contracts/${newId}/obligations.json`, []);
      await searchIndex.indexContract(savedChild);

      const savedParent = await storage.writeJson(rel, {
        ...existing,
        status: 'Renewed',
        relatedContractIds: [...new Set([...(existing.relatedContractIds || []), newId])],
        updatedAt: now
      });
      await searchIndex.indexContract(savedParent);

      await storage.appendAuditEntry({
        userId: req.user.id,
        userEmail: req.user.email,
        action: 'CONTRACT_RENEWED',
        recordType: 'Contract',
        recordId: id,
        before: { status: existing.status },
        after: { status: 'Renewed', renewedChildId: newId, renewedChildRef: newRef }
      });

      return res.status(201).json({ parent: savedParent, renewedContract: savedChild });
    } catch (err) {
      return res.status(err.status || 500).json({ error: err.message });
    }
  });

  // Terminate Contract (PS-08)
  router.post('/:id/terminate', auth.requireAuth, async (req, res) => {
    try {
      if (!['Legal', 'Admin'].includes(req.user.role)) {
        return res.status(403).json({ error: 'Only Legal or Admin can terminate a contract.' });
      }
      const { terminationDate, reason, settlementNotes } = req.body || {};
      if (!terminationDate || !String(reason || '').trim()) {
        return res.status(400).json({ error: 'Termination date and reason are mandatory.' });
      }
      const rel = `contracts/${req.params.id}/contract.json`;
      const existing = storage.readJsonSync(rel, null);
      if (!existing) return res.status(404).json({ error: 'Contract not found.' });

      const saved = await storage.writeJson(rel, {
        ...existing,
        status: 'Terminated',
        terminationDetails: {
          terminationDate,
          reason: String(reason).trim(),
          settlementNotes: String(settlementNotes || '').trim(),
          terminatedBy: req.user.id
        },
        updatedAt: new Date().toISOString()
      });
      await searchIndex.indexContract(saved);
      await storage.appendAuditEntry({
        userId: req.user.id,
        userEmail: req.user.email,
        action: 'CONTRACT_TERMINATED',
        recordType: 'Contract',
        recordId: saved.id,
        before: { status: existing.status },
        after: { status: 'Terminated', terminationDate, reason }
      });
      return res.json({ contract: saved });
    } catch (err) {
      return res.status(err.status || 500).json({ error: err.message });
    }
  });

  // Archive / Legal Hold (BR-04, AD-04, AD-07)
  router.post('/:id/archive', auth.requireRoles('Admin'), async (req, res) => {
    try {
      const reason = String(req.body?.reason || '').trim();
      if (!reason) return res.status(400).json({ error: 'Archival reason is mandatory (BR-04).' });
      const rel = `contracts/${req.params.id}/contract.json`;
      const existing = storage.readJsonSync(rel, null);
      if (!existing) return res.status(404).json({ error: 'Contract not found.' });
      if (existing.legalHold) {
        return res.status(400).json({ error: 'Cannot archive a contract placed under Legal Hold (AD-07).' });
      }
      const saved = await storage.writeJson(rel, {
        ...existing,
        archived: true,
        archiveReason: reason,
        archivedAt: new Date().toISOString(),
        status: 'Archived',
        updatedAt: new Date().toISOString()
      });
      await searchIndex.indexContract(saved);
      await storage.appendAuditEntry({
        userId: req.user.id,
        userEmail: req.user.email,
        action: 'CONTRACT_ARCHIVED',
        recordType: 'Contract',
        recordId: saved.id,
        before: { status: existing.status, archived: false },
        after: { status: 'Archived', archived: true, reason }
      });
      return res.json({ contract: saved });
    } catch (err) {
      return res.status(err.status || 500).json({ error: err.message });
    }
  });

  router.post('/:id/legal-hold', auth.requireRoles('Admin'), async (req, res) => {
    try {
      const rel = `contracts/${req.params.id}/contract.json`;
      const existing = storage.readJsonSync(rel, null);
      if (!existing) return res.status(404).json({ error: 'Contract not found.' });
      const legalHold = Boolean(req.body?.legalHold);
      const saved = await storage.writeJson(rel, {
        ...existing,
        legalHold,
        legalHoldReason: String(req.body?.reason || ''),
        updatedAt: new Date().toISOString()
      });
      await searchIndex.indexContract(saved);
      await storage.appendAuditEntry({
        userId: req.user.id,
        userEmail: req.user.email,
        action: legalHold ? 'LEGAL_HOLD_APPLIED' : 'LEGAL_HOLD_RELEASED',
        recordType: 'Contract',
        recordId: saved.id,
        after: { legalHold }
      });
      return res.json({ contract: saved });
    } catch (err) {
      return res.status(err.status || 500).json({ error: err.message });
    }
  });

  // Obligations (PS-02)
  router.post('/:id/obligations', auth.requireAuth, async (req, res) => {
    try {
      const id = req.params.id;
      const contract = storage.readJsonSync(`contracts/${id}/contract.json`, null);
      if (!contract) return res.status(404).json({ error: 'Contract not found.' });
      if (!canEditContract(req.user, contract)) return res.status(403).json({ error: 'Forbidden.' });

      const b = req.body || {};
      if (!b.description || !b.dueDate) {
        return res.status(400).json({ error: 'Obligation description and due date are required.' });
      }
      const rel = `contracts/${id}/obligations.json`;
      const list = storage.readJsonSync(rel, []);
      const item = {
        id: generateId('obl'),
        description: String(b.description).trim(),
        ownerId: b.ownerId || contract.ownerId,
        ownerName: b.ownerName || '',
        dueDate: b.dueDate,
        recurrence: b.recurrence || 'One-time',
        status: 'Pending',
        createdAt: new Date().toISOString()
      };
      const updated = [...list, item];
      await storage.writeJson(rel, updated);
      return res.status(201).json({ obligation: item, obligations: updated });
    } catch (err) {
      return res.status(500).json({ error: err.message });
    }
  });

  router.patch('/:id/obligations/:oblId', auth.requireAuth, async (req, res) => {
    try {
      const id = req.params.id;
      const rel = `contracts/${id}/obligations.json`;
      const list = storage.readJsonSync(rel, []);
      const idx = list.findIndex((o) => o.id === req.params.oblId);
      if (idx === -1) return res.status(404).json({ error: 'Obligation not found.' });
      list[idx] = { ...list[idx], status: req.body?.status || list[idx].status, completionNote: req.body?.completionNote || list[idx].completionNote || '' };
      await storage.writeJson(rel, list);
      return res.json({ obligation: list[idx], obligations: list });
    } catch (err) {
      return res.status(500).json({ error: err.message });
    }
  });

  // Export complete ZIP bundle (RS-10)
  router.get('/:id/bundle', auth.requireAuth, async (req, res) => {
    const id = req.params.id;
    const contract = storage.readJsonSync(`contracts/${id}/contract.json`, null);
    if (!contract) return res.status(404).json({ error: 'Contract not found.' });
    if (!canViewContract(req.user, contract, getPendingApproverIds(storage, id))) {
      return res.status(403).json({ error: 'Access denied.' });
    }

    const zip = new AdmZip();
    zip.addFile('contract.json', Buffer.from(JSON.stringify(contract, null, 2)));
    const versions = storage.readJsonSync(`contracts/${id}/versions.json`, []);
    zip.addFile('versions.json', Buffer.from(JSON.stringify(versions, null, 2)));
    zip.addFile('approvals.json', Buffer.from(JSON.stringify(storage.readJsonSync(`contracts/${id}/approvals.json`, {}), null, 2)));
    zip.addFile('comments.json', Buffer.from(JSON.stringify(storage.readJsonSync(`contracts/${id}/comments.json`, []), null, 2)));
    zip.addFile('obligations.json', Buffer.from(JSON.stringify(storage.readJsonSync(`contracts/${id}/obligations.json`, []), null, 2)));
    zip.addFile('audit.json', Buffer.from(JSON.stringify(storage.readAuditEntries({ recordId: id, limit: 500 }), null, 2)));

    for (const v of versions) {
      const buf = await storage.readFileBuffer(v.storedPath);
      if (buf) zip.addFile(`files/v${v.versionNumber}_${sanitizeFilename(v.filename)}`, buf);
    }

    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="${contract.referenceId}_bundle.zip"`);
    return res.send(zip.toBuffer());
  });

  return router;
}

module.exports = { createContractRouter, getPendingApproverIds };
