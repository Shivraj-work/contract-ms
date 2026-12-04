const express = require('express');
const multer = require('multer');
const AdmZip = require('adm-zip');
const path = require('path');
const { generateId, sha256 } = require('../utils/crypto');
const {
  isValidGSTIN,
  isValidPAN,
  isValidUdyam,
  escapeCsvCell,
  extractTextFromBuffer,
  sanitizeFilename
} = require('../utils/validators');
const { canViewContract, canManageTemplates } = require('../services/permissions');
const { getPendingApproverIds } = require('./contractRoutes');
const { computeNoticeDeadline } = require('../services/lifecycleService');

function parseCsv(csvText) {
  const rows = [];
  let row = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < csvText.length; i++) {
    const ch = csvText[i];
    const next = csvText[i + 1];
    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell.trim());
      cell = '';
    } else if (ch === '\n' || (ch === '\r' && next === '\n')) {
      if (ch === '\r') i++;
      row.push(cell.trim());
      if (row.some((c) => c !== '')) rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell.trim());
    if (row.some((c) => c !== '')) rows.push(row);
  }
  if (rows.length === 0) return [];
  const headers = rows[0];
  return rows.slice(1).map((r) => {
    const obj = {};
    headers.forEach((h, idx) => {
      obj[h] = r[idx] !== undefined ? r[idx] : '';
    });
    return obj;
  });
}

function createWorkspaceRouter({ storage, searchIndex, notifications, lifecycleService, auth }) {
  const router = express.Router();
  const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 50 * 1024 * 1024 } });

  // Templates (TC-01..TC-07)
  router.get('/templates', auth.requireAuth, (req, res) => {
    const list = storage.listJsonDirSync('templates');
    return res.json({ templates: list });
  });

  router.post('/templates', auth.requireAuth, async (req, res) => {
    if (!canManageTemplates(req.user)) return res.status(403).json({ error: 'Forbidden.' });
    const b = req.body || {};
    if (!b.name || !b.body) return res.status(400).json({ error: 'Template name and body are required.' });
    const id = generateId('tpl');
    const tpl = await storage.writeJson(`templates/${id}.json`, {
      id,
      name: String(b.name).trim(),
      category: b.category || 'MSA',
      version: b.version || '1.0',
      effectiveDate: b.effectiveDate || new Date().toISOString().slice(0, 10),
      status: b.status || 'Published',
      body: String(b.body),
      createdBy: req.user.id,
      createdAt: new Date().toISOString()
    });
    return res.status(201).json({ template: tpl });
  });

  router.post('/templates/:id/retire', auth.requireAuth, async (req, res) => {
    if (!canManageTemplates(req.user)) return res.status(403).json({ error: 'Forbidden.' });
    const rel = `templates/${req.params.id}.json`;
    const tpl = storage.readJsonSync(rel, null);
    if (!tpl) return res.status(404).json({ error: 'Template not found.' });
    const saved = await storage.writeJson(rel, { ...tpl, status: 'Retired' });
    return res.json({ template: saved });
  });

  router.post('/templates/:id/render', auth.requireAuth, (req, res) => {
    const tpl = storage.readJsonSync(`templates/${req.params.id}.json`, null);
    if (!tpl) return res.status(404).json({ error: 'Template not found.' });
    const data = req.body?.fields || {};
    let rendered = String(tpl.body || '');
    rendered = rendered.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_, key) => {
      return data[key] !== undefined && data[key] !== '' ? String(data[key]) : `[${key}]`;
    });
    return res.json({ renderedText: rendered, template: tpl });
  });

  // Clauses (TC-03)
  router.get('/clauses', auth.requireAuth, (req, res) => {
    return res.json({ clauses: storage.listJsonDirSync('clauses') });
  });

  router.post('/clauses', auth.requireAuth, async (req, res) => {
    if (!canManageTemplates(req.user)) return res.status(403).json({ error: 'Forbidden.' });
    const b = req.body || {};
    if (!b.name || !b.approvedText) return res.status(400).json({ error: 'Clause name and approved text are required.' });
    const id = generateId('cls');
    const cls = await storage.writeJson(`clauses/${id}.json`, {
      id,
      name: String(b.name).trim(),
      category: b.category || 'General',
      riskTag: b.riskTag || 'Medium',
      version: b.version || '1.0',
      effectiveDate: b.effectiveDate || new Date().toISOString().slice(0, 10),
      approvedText: String(b.approvedText),
      fallbackText: String(b.fallbackText || ''),
      status: b.status || 'Published'
    });
    return res.status(201).json({ clause: cls });
  });

  // Counterparties (AD-01, IC-01, IC-05)
  router.get('/counterparties', auth.requireAuth, (req, res) => {
    return res.json({ counterparties: storage.listJsonDirSync('counterparties') });
  });

  router.post('/counterparties', auth.requireAuth, async (req, res) => {
    if (!['Admin', 'Legal', 'Requester'].includes(req.user.role)) {
      return res.status(403).json({ error: 'Forbidden.' });
    }
    const b = req.body || {};
    if (!b.name) return res.status(400).json({ error: 'Counterparty name is required.' });
    if (b.gstin && !isValidGSTIN(b.gstin)) return res.status(400).json({ error: 'Invalid GSTIN format (15-char Indian GSTIN).' });
    if (b.pan && !isValidPAN(b.pan)) return res.status(400).json({ error: 'Invalid PAN format (e.g., ABCDE1234F).' });
    if (b.udyamNumber && !isValidUdyam(b.udyamNumber)) return res.status(400).json({ error: 'Invalid Udyam number format (UDYAM-XX-00-0000000).' });

    const id = generateId('cp');
    const cp = await storage.writeJson(`counterparties/${id}.json`, {
      id,
      name: String(b.name).trim(),
      type: b.type || 'Vendor',
      gstin: String(b.gstin || '').trim().toUpperCase(),
      pan: String(b.pan || '').trim().toUpperCase(),
      msmeFlag: Boolean(b.msmeFlag),
      udyamNumber: String(b.udyamNumber || '').trim().toUpperCase(),
      state: b.state || '',
      country: b.country || 'India',
      address: b.address || '',
      contactName: b.contactName || '',
      contactEmail: b.contactEmail || '',
      contactPhone: b.contactPhone || '',
      status: 'Active',
      createdAt: new Date().toISOString()
    });
    return res.status(201).json({ counterparty: cp });
  });

  // Workflows & Delegations (AP-01, AP-05)
  router.get('/workflows', auth.requireAuth, (req, res) => {
    return res.json({ workflows: storage.listJsonDirSync('workflows') });
  });

  router.post('/workflows', auth.requireRoles('Admin', 'Legal'), async (req, res) => {
    const b = req.body || {};
    if (!b.name || !Array.isArray(b.steps) || b.steps.length === 0) {
      return res.status(400).json({ error: 'Rule name and at least one approval step are required.' });
    }
    const id = b.id || generateId('wf');
    const saved = await storage.writeJson(`workflows/${id}.json`, {
      id,
      name: String(b.name).trim(),
      priority: Number(b.priority || 15),
      minValue: Number(b.minValue || 0),
      maxValue: Number(b.maxValue || 0),
      contractTypes: Array.isArray(b.contractTypes) ? b.contractTypes : [],
      departments: Array.isArray(b.departments) ? b.departments : [],
      active: b.active !== false,
      steps: b.steps
    });
    return res.status(201).json({ workflow: saved });
  });

  router.get('/delegations', auth.requireAuth, (req, res) => {
    return res.json({ delegations: storage.listJsonDirSync('delegations') });
  });

  router.post('/delegations', auth.requireAuth, async (req, res) => {
    const b = req.body || {};
    const delegatorId = req.user.role === 'Admin' && b.delegatorId ? b.delegatorId : req.user.id;
    if (!b.delegateId || b.delegateId === delegatorId) {
      return res.status(400).json({ error: 'Select a valid delegate user different from delegator.' });
    }
    const id = generateId('del');
    const saved = await storage.writeJson(`delegations/${id}.json`, {
      id,
      delegatorId,
      delegateId: b.delegateId,
      startDate: b.startDate || new Date().toISOString().slice(0, 10),
      endDate: b.endDate || '',
      active: true,
      createdAt: new Date().toISOString()
    });
    return res.status(201).json({ delegation: saved });
  });

  // Pending Approvals Queue (AP-07)
  router.get('/approvals/pending', auth.requireAuth, (req, res) => {
    const ids = storage.listSubdirsSync('contracts');
    const myPending = [];
    const allPending = [];

    for (const id of ids) {
      const contract = storage.readJsonSync(`contracts/${id}/contract.json`, null);
      if (!contract || contract.status !== 'In Approval') continue;
      const ap = storage.readJsonSync(`contracts/${id}/approvals.json`, null);
      if (!ap || !ap.activeRun) continue;
      const pendingSteps = (ap.activeRun.steps || []).filter((s) => s.status === 'pending');

      for (const s of pendingSteps) {
        const item = {
          contractId: contract.id,
          referenceId: contract.referenceId,
          title: contract.title,
          type: contract.type,
          value: contract.value,
          currency: contract.currency,
          department: contract.department,
          stepId: s.id,
          stepLabel: s.label,
          approverId: s.approverId,
          approverName: s.approverName,
          assignedAt: s.assignedAt,
          slaHours: s.slaHours
        };
        if (s.approverId === req.user.id) myPending.push(item);
        if (req.user.role === 'Admin' || req.user.role === 'Legal' || req.user.role === 'Auditor') {
          allPending.push(item);
        }
      }
    }

    return res.json({ myPending, allPending });
  });

  // Notifications (NT-01..NT-06)
  router.get('/notifications', auth.requireAuth, (req, res) => {
    return res.json({ notifications: notifications.getUserNotifications(req.user.id) });
  });

  router.post('/notifications/read', auth.requireAuth, async (req, res) => {
    const updated = await notifications.markRead(req.user.id, req.body?.notificationId || null);
    return res.json({ notifications: updated });
  });

  // Reports & Dashboard (RP-01..RP-06)
  router.get('/reports/dashboard', auth.requireAuth, (req, res) => {
    const ids = storage.listSubdirsSync('contracts');
    const byStatus = {};
    const byType = {};
    const expiringSoon = [];
    let activeTotalValue = 0;
    let myPendingApprovals = 0;

    for (const id of ids) {
      const c = storage.readJsonSync(`contracts/${id}/contract.json`, null);
      if (!c || c.archived) continue;
      const pendingApprovers = getPendingApproverIds(storage, id);
      if (!canViewContract(req.user, c, pendingApprovers)) continue;

      byStatus[c.status] = (byStatus[c.status] || 0) + 1;
      byType[c.type] = (byType[c.type] || 0) + 1;
      if (c.status === 'Executed (Active)' || c.status === 'Expiring') {
        activeTotalValue += Number(c.value || 0);
      }
      if (c.status === 'Expiring') {
        expiringSoon.push({
          id: c.id,
          referenceId: c.referenceId,
          title: c.title,
          endDate: c.endDate,
          noticeDeadlineDate: c.noticeDeadlineDate,
          renewalType: c.renewalType
        });
      }
      if (c.status === 'In Approval' && pendingApprovers.includes(req.user.id)) {
        myPendingApprovals++;
      }
    }

    return res.json({
      totalVisible: Object.values(byStatus).reduce((a, b) => a + b, 0),
      activeTotalValue,
      myPendingApprovals,
      byStatus,
      byType,
      expiringSoon: expiringSoon.sort((a, b) => String(a.endDate).localeCompare(String(b.endDate)))
    });
  });

  router.get('/reports/compliance', auth.requireAuth, (req, res) => {
    const ids = storage.listSubdirsSync('contracts');
    const counterparties = storage.listJsonDirSync('counterparties');
    const cpMap = new Map(counterparties.map((c) => [c.id, c]));
    const exceptions = [];

    for (const id of ids) {
      const c = storage.readJsonSync(`contracts/${id}/contract.json`, null);
      if (!c || c.archived) continue;
      if (!canViewContract(req.user, c, getPendingApproverIds(storage, id))) continue;

      const issues = [];
      if ((c.status === 'Executed (Active)' || c.status === 'Expiring') && !c.signedVersionId) {
        issues.push('Missing signed copy');
      }
      if ((c.status === 'Executed (Active)' || c.status === 'Expiring') && c.stampApplicable === 'Applicable' && !c.stampDetails) {
        issues.push('Missing stamp duty details');
      }
      if (c.legacyNeedsReview) {
        issues.push('Legacy import needs review');
      }
      const versions = storage.readJsonSync(`contracts/${id}/versions.json`, []);
      if (versions.some((v) => v.ocrPending)) {
        issues.push('Scanned PDF (OCR pending)');
      }
      const cp = cpMap.get(c.counterpartyId);
      if (cp && cp.msmeFlag) {
        issues.push('MSME vendor (45-day MSMED Act payment timeline)');
      }
      if (c.personalDataFlag && !c.dpaAttached) {
        issues.push('Personal data flagged without DPA attachment');
      }
      if (issues.length > 0) {
        exceptions.push({
          id: c.id,
          referenceId: c.referenceId,
          title: c.title,
          status: c.status,
          counterpartyName: cp ? cp.name : '',
          issues
        });
      }
    }
    return res.json({ exceptions });
  });

  router.get('/reports/counterparty-exposure', auth.requireAuth, (req, res) => {
    const ids = storage.listSubdirsSync('contracts');
    const counterparties = storage.listJsonDirSync('counterparties');
    const cpMap = new Map(counterparties.map((c) => [c.id, c]));
    const agg = new Map();

    for (const id of ids) {
      const c = storage.readJsonSync(`contracts/${id}/contract.json`, null);
      if (!c || c.archived) continue;
      if (!canViewContract(req.user, c, getPendingApproverIds(storage, id))) continue;

      const cpId = c.counterpartyId || 'unassigned';
      const cp = cpMap.get(cpId);
      if (!agg.has(cpId)) {
        agg.set(cpId, {
          counterpartyId: cpId,
          name: cp ? cp.name : 'Unassigned',
          gstin: cp ? cp.gstin : '',
          msmeFlag: cp ? Boolean(cp.msmeFlag) : false,
          contractCount: 0,
          activeCount: 0,
          totalValue: 0
        });
      }
      const row = agg.get(cpId);
      row.contractCount++;
      if (['Executed (Active)', 'Expiring'].includes(c.status)) row.activeCount++;
      row.totalValue += Number(c.value || 0);
    }

    return res.json({ exposure: Array.from(agg.values()).sort((a, b) => b.totalValue - a.totalValue) });
  });

  router.get('/reports/export.csv', auth.requireAuth, (req, res) => {
    const ids = storage.listSubdirsSync('contracts');
    const counterparties = storage.listJsonDirSync('counterparties');
    const cpMap = new Map(counterparties.map((c) => [c.id, c]));

    const headers = [
      'Reference ID', 'Title', 'Type', 'Status', 'Counterparty', 'GSTIN', 'Value', 'Currency',
      'Start Date', 'End Date', 'Notice Deadline', 'Renewal Type', 'Department', 'Entity',
      'Confidentiality', 'Governing Law', 'Stamp Applicability'
    ];
    const lines = [headers.map(escapeCsvCell).join(',')];

    for (const id of ids) {
      const c = storage.readJsonSync(`contracts/${id}/contract.json`, null);
      if (!c) continue;
      if (!canViewContract(req.user, c, getPendingApproverIds(storage, id))) continue;
      const cp = cpMap.get(c.counterpartyId);
      lines.push(
        [
          c.referenceId, c.title, c.type, c.status, cp ? cp.name : '', cp ? cp.gstin : '',
          c.value, c.currency, c.startDate, c.endDate, c.noticeDeadlineDate, c.renewalType,
          c.department, c.entity, c.confidentiality, c.governingLaw, c.stampApplicable
        ]
          .map(escapeCsvCell)
          .join(',')
      );
    }

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="contracts_export.csv"');
    return res.send(lines.join('\n'));
  });

  // Legacy Bulk Import (RS-04, Section 15)
  router.post(
    '/imports/legacy',
    auth.requireRoles('Admin', 'Legal'),
    upload.fields([
      { name: 'csvFile', maxCount: 1 },
      { name: 'bundleZip', maxCount: 1 }
    ]),
    async (req, res) => {
      try {
        const csvFile = req.files?.csvFile?.[0];
        if (!csvFile) return res.status(400).json({ error: 'csvFile is required.' });
        const dryRun = req.query.dryRun === 'true' || req.body?.dryRun === 'true';

        let zipMap = null;
        const zipFile = req.files?.bundleZip?.[0];
        if (zipFile) {
          const zip = new AdmZip(zipFile.buffer);
          zipMap = new Map();
          for (const entry of zip.getEntries()) {
            if (!entry.isDirectory) {
              zipMap.set(entry.entryName.replace(/^\/+/, ''), entry.getData());
              zipMap.set(path.basename(entry.entryName), entry.getData());
            }
          }
        }

        const rows = parseCsv(csvFile.buffer.toString('utf8'));
        const users = storage.listJsonDirSync('users');
        const counterparties = storage.listJsonDirSync('counterparties');
        const existingContracts = storage.listSubdirsSync('contracts').map((id) =>
          storage.readJsonSync(`contracts/${id}/contract.json`, null)
        );

        const report = {
          dryRun,
          totalRows: rows.length,
          validCount: 0,
          importedCount: 0,
          skippedCount: 0,
          failedCount: 0,
          errors: [],
          needsReviewCount: 0
        };

        const batchId = generateId('imp');

        for (let idx = 0; idx < rows.length; idx++) {
          const r = rows[idx];
          const rowNum = idx + 2; // 1-based with header
          const rowErrors = [];

          if (!r.title) rowErrors.push('Missing title');
          if (!r.type) rowErrors.push('Missing type');
          if (!r.counterpartyName) rowErrors.push('Missing counterpartyName');
          if (r.gstin && !isValidGSTIN(r.gstin)) rowErrors.push(`Invalid GSTIN: ${r.gstin}`);
          if (r.pan && !isValidPAN(r.pan)) rowErrors.push(`Invalid PAN: ${r.pan}`);
          if (r.filePath && zipMap && !zipMap.has(r.filePath) && !zipMap.has(path.basename(r.filePath))) {
            rowErrors.push(`File not found in ZIP bundle: ${r.filePath}`);
          }

          if (rowErrors.length > 0) {
            report.failedCount++;
            report.errors.push({ row: rowNum, legacyId: r.legacyId || '', errors: rowErrors });
            continue;
          }

          report.validCount++;
          if (dryRun) continue;

          // Idempotency check by legacyId
          if (r.legacyId && existingContracts.some((c) => c && c.legacyId === r.legacyId)) {
            report.skippedCount++;
            continue;
          }

          // Find or create counterparty
          let cp = counterparties.find((c) => c.name.toLowerCase() === r.counterpartyName.toLowerCase());
          if (!cp) {
            const cpId = generateId('cp');
            cp = await storage.writeJson(`counterparties/${cpId}.json`, {
              id: cpId,
              name: r.counterpartyName,
              type: 'Vendor',
              gstin: String(r.gstin || '').toUpperCase(),
              pan: String(r.pan || '').toUpperCase(),
              status: 'Active',
              createdAt: new Date().toISOString()
            });
            counterparties.push(cp);
          }

          const owner = users.find((u) => u.email.toLowerCase() === String(r.ownerEmail || '').toLowerCase()) || req.user;
          const id = generateId('cnt');
          const referenceId = await storage.nextContractRefId();
          const now = new Date().toISOString();
          const noticePeriodDays = Number(r.noticePeriodDays || 30);
          const needsReview = !r.endDate || !r.noticePeriodDays || !r.pan;
          if (needsReview) report.needsReviewCount++;

          const contract = {
            id,
            referenceId,
            legacyId: r.legacyId || '',
            legacyImportBatchId: batchId,
            legacyNeedsReview: needsReview,
            title: r.title,
            type: r.type,
            status: r.status || 'Executed (Active)',
            counterpartyId: cp.id,
            value: Number(r.value || 0),
            currency: r.currency || 'INR',
            startDate: r.startDate || '',
            endDate: r.endDate || '',
            renewalType: r.renewalType || 'Fixed',
            noticePeriodDays,
            noticeDeadlineDate: computeNoticeDeadline(r.endDate, noticePeriodDays),
            department: r.department || 'Operations',
            entity: r.entity || 'Apex Technologies Pvt Ltd',
            requesterId: owner.id,
            ownerId: owner.id,
            confidentiality: 'Standard',
            governingLaw: 'Laws of India',
            stampApplicable: r.stampAmount ? 'Applicable' : 'Not Applicable',
            stampDetails: r.stampAmount ? { state: r.stampState || '', amount: Number(r.stampAmount), certificateNumber: r.stampCertificate || '' } : null,
            stampExemptionReason: r.stampAmount ? '' : 'Legacy import — stamp details pending verification',
            archived: false,
            legalHold: false,
            createdAt: now,
            updatedAt: now
          };

          const versions = [];
          if (r.filePath && zipMap) {
            const buf = zipMap.get(r.filePath) || zipMap.get(path.basename(r.filePath));
            if (buf) {
              const verId = generateId('ver');
              const cleanName = sanitizeFilename(path.basename(r.filePath));
              const storedPath = `contracts/${id}/versions/${verId}_${cleanName}`;
              await storage.writeBinaryFile(storedPath, buf);
              const { text, ocrPending } = extractTextFromBuffer(path.extname(cleanName), buf);
              let extractedTextPath = '';
              if (text) {
                extractedTextPath = `contracts/${id}/versions/${verId}.extracted.txt`;
                await storage.writeBinaryFile(extractedTextPath, Buffer.from(text, 'utf8'));
              }
              versions.push({
                id: verId,
                versionNumber: 1,
                stage: 'Executed',
                filename: cleanName,
                storedPath,
                extractedTextPath,
                sizeBytes: buf.length,
                sha256: sha256(buf),
                ocrPending,
                locked: true,
                uploadedBy: req.user.id,
                uploadedByName: req.user.name,
                changeNote: 'Legacy bulk import',
                uploadedAt: now
              });
              contract.signedVersionId = verId;
              contract.finalVersionId = verId;
            }
          }

          const saved = await storage.writeJson(`contracts/${id}/contract.json`, contract);
          await storage.writeJson(`contracts/${id}/versions.json`, versions);
          await storage.writeJson(`contracts/${id}/comments.json`, []);
          await storage.writeJson(`contracts/${id}/approvals.json`, { activeRun: null, history: [] });
          await storage.writeJson(`contracts/${id}/obligations.json`, []);
          await searchIndex.indexContract(saved);
          report.importedCount++;
        }

        await storage.writeJson(`imports/${batchId}.json`, {
          id: batchId,
          uploadedBy: req.user.id,
          createdAt: new Date().toISOString(),
          report
        });

        await storage.appendAuditEntry({
          userId: req.user.id,
          userEmail: req.user.email,
          action: dryRun ? 'LEGACY_IMPORT_DRY_RUN' : 'LEGACY_IMPORT_EXECUTED',
          recordType: 'ImportBatch',
          recordId: batchId,
          after: report
        });

        return res.json({ batchId, report });
      } catch (err) {
        return res.status(500).json({ error: err.message });
      }
    }
  );

  // Manual lifecycle sweep trigger
  router.post('/lifecycle/sweep', auth.requireRoles('Admin', 'Legal'), async (req, res) => {
    const summary = await lifecycleService.runDailySweep();
    return res.json({ summary });
  });

  return router;
}

module.exports = { createWorkspaceRouter };
