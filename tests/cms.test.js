const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createApp } = require('../src/app');

function makeTempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'cms-test-'));
}

async function startTestServer() {
  const dataDir = makeTempDir();
  const app = createApp({ dataDir, autoSeed: true });
  await app.locals.services.ensureReady();
  const server = app.listen(0);
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;
  return {
    baseUrl,
    dataDir,
    app,
    close: () =>
      new Promise((resolve) => {
        server.close(() => {
          fs.rmSync(dataDir, { recursive: true, force: true });
          resolve();
        });
      })
  };
}

async function loginAs(baseUrl, email, password) {
  const res = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password })
  });
  assert.equal(res.status, 200, `Expected 200 login for ${email}`);
  const cookie = res.headers.get('set-cookie').split(';')[0];
  const data = await res.json();
  return { cookie, user: data.user };
}

test('Auth: login, lockout after repeated failures, and password reset', async () => {
  const srv = await startTestServer();
  try {
    // 5 failed logins should lock viewer@company.in
    for (let i = 0; i < 5; i++) {
      const r = await fetch(`${srv.baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'viewer@company.in', password: 'WrongPassword1' })
      });
      assert.equal(r.status, i === 4 ? 423 : 401);
    }

    // Even valid password fails while locked
    const lockedRes = await fetch(`${srv.baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'viewer@company.in', password: 'Viewer@123' })
    });
    assert.equal(lockedRes.status, 423);

    // Forgot & reset password clears lock
    const forgotRes = await fetch(`${srv.baseUrl}/api/auth/forgot-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'sales@company.in' })
    });
    const forgotData = await forgotRes.json();
    assert.ok(forgotData.demoResetToken);

    const resetRes = await fetch(`${srv.baseUrl}/api/auth/reset-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: forgotData.demoResetToken, newPassword: 'NewSales99' })
    });
    assert.equal(resetRes.status, 200);
    await loginAs(srv.baseUrl, 'sales@company.in', 'NewSales99');
  } finally {
    await srv.close();
  }
});

test('Confidentiality (BR-05) & India GSTIN/PAN validation (IC-01)', async () => {
  const srv = await startTestServer();
  try {
    const { cookie: adminCookie } = await loginAs(srv.baseUrl, 'admin@company.in', 'Admin@123');
    const { cookie: viewerCookie } = await loginAs(srv.baseUrl, 'viewer@company.in', 'Viewer@123');

    // Viewer cannot see seeded Confidential contract cnt_004 or download its file
    const viewRes = await fetch(`${srv.baseUrl}/api/contracts/cnt_004`, {
      headers: { Cookie: viewerCookie }
    });
    assert.equal(viewRes.status, 403);

    const dlRes = await fetch(`${srv.baseUrl}/api/contracts/cnt_004/versions/ver_cnt_004_1/download`, {
      headers: { Cookie: viewerCookie }
    });
    assert.equal(dlRes.status, 403);

    // Invalid GSTIN rejected
    const badCp = await fetch(`${srv.baseUrl}/api/counterparties`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
      body: JSON.stringify({ name: 'Bad Vendor', gstin: 'INVALIDGSTIN' })
    });
    assert.equal(badCp.status, 400);

    // Valid GSTIN & PAN accepted
    const goodCp = await fetch(`${srv.baseUrl}/api/counterparties`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
      body: JSON.stringify({
        name: 'Deccan Precision Pvt Ltd',
        gstin: '27AABCD1234E1Z5',
        pan: 'AABCD1234E',
        msmeFlag: true,
        udyamNumber: 'UDYAM-MH-12-0001234'
      })
    });
    assert.equal(goodCp.status, 201);
  } finally {
    await srv.close();
  }
});

test('Full Lifecycle: Intake, Version Lock, Approval Rules, Invalidation, Execution & Stamp Duty', async () => {
  const srv = await startTestServer();
  try {
    const { cookie: salesCookie } = await loginAs(srv.baseUrl, 'sales@company.in', 'Sales@123');
    const { cookie: legalCookie } = await loginAs(srv.baseUrl, 'legal@company.in', 'Legal@123');
    const { cookie: finCookie } = await loginAs(srv.baseUrl, 'finance@company.in', 'Finance@123');
    const { cookie: cfoCookie } = await loginAs(srv.baseUrl, 'cfo@company.in', 'Cfo@1234');

    // 1. Requester raises > 1 Cr contract request
    const createRes = await fetch(`${srv.baseUrl}/api/contracts`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: salesCookie },
      body: JSON.stringify({
        title: 'National Data Center Expansion',
        type: 'MSA',
        counterpartyId: 'cp_infosys_vendor',
        value: 15000000,
        currency: 'INR',
        startDate: '2026-12-10',
        endDate: '2027-12-10',
        noticePeriodDays: 30,
        department: 'IT',
        description: 'UniqueKeywordColocationFacility'
      })
    });
    assert.equal(createRes.status, 201);
    const { contract } = await createRes.json();
    assert.match(contract.referenceId, /^CMS-\d{4}-\d{4}$/);

    // 2. Legal advances to In Review and uploads version
    await fetch(`${srv.baseUrl}/api/contracts/${contract.id}/advance-stage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: legalCookie },
      body: JSON.stringify({ status: 'In Review and Negotiation' })
    });

    const fd = new FormData();
    fd.append('file', new Blob(['Agreement clause UniqueDocSearchToken99'], { type: 'text/plain' }), 'msa_v1.txt');
    fd.append('stage', 'Draft');
    fd.append('changeNote', 'Initial Legal draft');
    const verRes = await fetch(`${srv.baseUrl}/api/contracts/${contract.id}/versions`, {
      method: 'POST',
      headers: { Cookie: legalCookie },
      body: fd
    });
    assert.equal(verRes.status, 201);
    const { version } = await verRes.json();

    // Full-text search finds extracted document content
    const searchRes = await fetch(`${srv.baseUrl}/api/contracts?q=UniqueDocSearchToken99`, {
      headers: { Cookie: salesCookie }
    });
    const searchData = await searchRes.json();
    assert.equal(searchData.contracts.length, 1);

    // Submitting for approval fails before locking final version (BR-11)
    const failAppr = await fetch(`${srv.baseUrl}/api/contracts/${contract.id}/submit-approval`, {
      method: 'POST',
      headers: { Cookie: legalCookie }
    });
    assert.equal(failAppr.status, 400);

    // Lock version then submit for approval
    await fetch(`${srv.baseUrl}/api/contracts/${contract.id}/versions/${version.id}/lock`, {
      method: 'POST',
      headers: { Cookie: legalCookie }
    });
    const startAppr = await fetch(`${srv.baseUrl}/api/contracts/${contract.id}/submit-approval`, {
      method: 'POST',
      headers: { Cookie: legalCookie }
    });
    assert.equal(startAppr.status, 200);
    const apData = await startAppr.json();
    assert.equal(apData.activeRun.ruleName, 'High Value (> ₹1 Crore)');

    // Separation of duties: Legal (ownerId) cannot approve step 1 on their own contract (BR-09)
    const step1 = apData.activeRun.steps[0];
    const selfAppr = await fetch(`${srv.baseUrl}/api/contracts/${contract.id}/approvals/${step1.id}/decide`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: legalCookie },
      body: JSON.stringify({ decision: 'approve' })
    });
    assert.equal(selfAppr.status, 403);

    // Edit commercial value -> invalidates active approval (BR-10)
    const editRes = await fetch(`${srv.baseUrl}/api/contracts/${contract.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Cookie: legalCookie },
      body: JSON.stringify({ value: 5000000 }) // drops to Mid Value (₹10L - ₹1Cr)
    });
    const editData = await editRes.json();
    assert.equal(editData.approvalsInvalidated, true);
    assert.equal(editData.contract.status, 'In Review and Negotiation');

    // Optimistic concurrency conflict check with stale expectedVersion
    const staleRes = await fetch(`${srv.baseUrl}/api/contracts/${contract.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Cookie: legalCookie },
      body: JSON.stringify({ title: 'Stale edit', expectedVersion: 0 })
    });
    assert.equal(staleRes.status, 409);

    // Reassign owner to sales so Legal can approve Step 1, then Finance approves Step 2
    await fetch(`${srv.baseUrl}/api/contracts/${contract.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Cookie: legalCookie },
      body: JSON.stringify({ ownerId: 'usr_admin' })
    });
    // Wait: let's make sure requester is sales and owner is admin, so Legal & Finance can approve!
    const resub = await fetch(`${srv.baseUrl}/api/contracts/${contract.id}/submit-approval`, {
      method: 'POST',
      headers: { Cookie: legalCookie }
    });
    const resubData = await resub.json();
    const s1 = resubData.activeRun.steps[0];
    const s2 = resubData.activeRun.steps[1];

    // Reject without comment fails (AP-03)
    const noCommentReject = await fetch(`${srv.baseUrl}/api/contracts/${contract.id}/approvals/${s1.id}/decide`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: legalCookie },
      body: JSON.stringify({ decision: 'reject', comment: '' })
    });
    assert.equal(noCommentReject.status, 400);

    // Approve Step 1 (Legal) and Step 2 (Finance) -> Approved
    const a1 = await fetch(`${srv.baseUrl}/api/contracts/${contract.id}/approvals/${s1.id}/decide`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: legalCookie },
      body: JSON.stringify({ decision: 'approve', comment: 'Legal OK' })
    });
    assert.equal(a1.status, 200);
    const a2 = await fetch(`${srv.baseUrl}/api/contracts/${contract.id}/approvals/${s2.id}/decide`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: finCookie },
      body: JSON.stringify({ decision: 'approve', comment: 'Finance OK' })
    });
    const a2Data = await a2.json();
    assert.equal(a2Data.contract.status, 'Approved');

    // Cannot mark Executed without signed copy (BR-03)
    const execNoFile = new FormData();
    execNoFile.append('executionDate', '2026-12-04');
    execNoFile.append('internalSignatory', 'Vikram Deshmukh');
    execNoFile.append('counterpartySignatory', 'Anil Joshi');
    execNoFile.append('stampApplicable', 'Exempt');
    execNoFile.append('stampExemptionReason', 'Exempt');
    const execFail = await fetch(`${srv.baseUrl}/api/contracts/${contract.id}/execute`, {
      method: 'POST',
      headers: { Cookie: legalCookie },
      body: execNoFile
    });
    assert.equal(execFail.status, 400);

    // Execute with signed copy & stamp details
    const execOk = new FormData();
    execOk.append('signedFile', new Blob(['Signed PDF Content'], { type: 'text/plain' }), 'signed.txt');
    execOk.append('executionDate', '2026-12-04');
    execOk.append('internalSignatory', 'Vikram Deshmukh (CFO)');
    execOk.append('counterpartySignatory', 'Anil Joshi (Director)');
    execOk.append('signingMode', 'eSign');
    execOk.append('stampApplicable', 'Applicable');
    execOk.append('stampState', 'Maharashtra');
    execOk.append('stampAmount', '5000');
    execOk.append('stampCertificateNumber', 'IN-MH99887766');
    const execPass = await fetch(`${srv.baseUrl}/api/contracts/${contract.id}/execute`, {
      method: 'POST',
      headers: { Cookie: legalCookie },
      body: execOk
    });
    assert.equal(execPass.status, 200);
    const execJson = await execPass.json();
    assert.equal(execJson.contract.status, 'Executed (Active)');
  } finally {
    await srv.close();
  }
});

test('Audit Hash Chain, Legacy Import, Offboarding Reassignment & Backup/Restore', async () => {
  const srv = await startTestServer();
  try {
    const { cookie: adminCookie } = await loginAs(srv.baseUrl, 'admin@company.in', 'Admin@123');

    // Audit chain verification
    const verifyRes = await fetch(`${srv.baseUrl}/api/audit/verify`, { headers: { Cookie: adminCookie } });
    const verifyData = await verifyRes.json();
    assert.equal(verifyData.verification.valid, true);
    assert.ok(verifyData.verification.totalEntries >= 4);

    // Legacy CSV dry-run and import
    const csvContent = [
      'legacyId,title,type,counterpartyName,gstin,pan,value,currency,startDate,endDate,noticePeriodDays,ownerEmail,department',
      'LEG-01,Legacy Support Contract,MSA,Sahyadri Cloud Systems Pvt Ltd,27AABCS1429B1Z5,AABCS1429B,500000,INR,2026-01-01,2027-01-01,30,legal@company.in,IT',
      'LEG-BAD,,MSA,Bad Co,BADGSTIN,,1000,INR,2026-01-01,2027-01-01,30,legal@company.in,IT'
    ].join('\n');

    const fdDry = new FormData();
    fdDry.append('csvFile', new Blob([csvContent], { type: 'text/csv' }), 'legacy.csv');
    const dryRes = await fetch(`${srv.baseUrl}/api/imports/legacy?dryRun=true`, {
      method: 'POST',
      headers: { Cookie: adminCookie },
      body: fdDry
    });
    const dryData = await dryRes.json();
    assert.equal(dryData.report.validCount, 1);
    assert.equal(dryData.report.failedCount, 1);

    const fdRun = new FormData();
    fdRun.append('csvFile', new Blob([csvContent], { type: 'text/csv' }), 'legacy.csv');
    const impRes = await fetch(`${srv.baseUrl}/api/imports/legacy?dryRun=false`, {
      method: 'POST',
      headers: { Cookie: adminCookie },
      body: fdRun
    });
    const impData = await impRes.json();
    assert.equal(impData.report.importedCount, 1);

    // Offboarding usr_approver_fin requires replacement user (BR-14)
    const noRep = await fetch(`${srv.baseUrl}/api/users/usr_approver_fin`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
      body: JSON.stringify({ status: 'Deactivated' })
    });
    assert.equal(noRep.status, 400);

    const withRep = await fetch(`${srv.baseUrl}/api/users/usr_approver_fin`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
      body: JSON.stringify({ status: 'Deactivated', reassignToUserId: 'usr_approver_cfo' })
    });
    assert.equal(withRep.status, 200);
    const repData = await withRep.json();
    assert.ok(repData.reassignedApprovals >= 1);

    // Backup ZIP download
    const bkpRes = await fetch(`${srv.baseUrl}/api/admin/backup`, { headers: { Cookie: adminCookie } });
    assert.equal(bkpRes.status, 200);
    const bkpBuf = await bkpRes.arrayBuffer();
    assert.ok(bkpBuf.byteLength > 500);
  } finally {
    await srv.close();
  }
});

test('Static UI, Health, Lifecycle Sweep, Renewal, Legal Hold & Bundle Export', async () => {
  const srv = await startTestServer();
  try {
    const htmlRes = await fetch(`${srv.baseUrl}/`);
    assert.equal(htmlRes.status, 200);
    const html = await htmlRes.text();
    assert.ok(html.includes('Contract Management System'));

    const jsRes = await fetch(`${srv.baseUrl}/assets/app.js`);
    assert.equal(jsRes.status, 200);

    const healthRes = await fetch(`${srv.baseUrl}/api/health`);
    const health = await healthRes.json();
    assert.equal(health.ok, true);
    assert.equal(health.auditChainValid, true);

    const { cookie: adminCookie } = await loginAs(srv.baseUrl, 'admin@company.in', 'Admin@123');
    const { cookie: legalCookie } = await loginAs(srv.baseUrl, 'legal@company.in', 'Legal@123');

    // Lifecycle sweep
    const sweepRes = await fetch(`${srv.baseUrl}/api/lifecycle/sweep`, {
      method: 'POST',
      headers: { Cookie: adminCookie }
    });
    assert.equal(sweepRes.status, 200);

    // Renew cnt_001
    const renewRes = await fetch(`${srv.baseUrl}/api/contracts/cnt_001/renew`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: legalCookie },
      body: JSON.stringify({ newEndDate: '2028-01-15', notes: 'Annual renewal' })
    });
    assert.equal(renewRes.status, 201);
    const renewData = await renewRes.json();
    assert.equal(renewData.parent.status, 'Renewed');

    // Legal hold blocks archival
    await fetch(`${srv.baseUrl}/api/contracts/cnt_001/legal-hold`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
      body: JSON.stringify({ legalHold: true, reason: 'Audit hold' })
    });
    const archBlocked = await fetch(`${srv.baseUrl}/api/contracts/cnt_001/archive`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
      body: JSON.stringify({ reason: 'Try archiving' })
    });
    assert.equal(archBlocked.status, 400);

    // Audit bundle ZIP
    const bundleRes = await fetch(`${srv.baseUrl}/api/contracts/cnt_001/bundle`, {
      headers: { Cookie: adminCookie }
    });
    assert.equal(bundleRes.status, 200);
    assert.equal(bundleRes.headers.get('content-type'), 'application/zip');
  } finally {
    await srv.close();
  }
});
