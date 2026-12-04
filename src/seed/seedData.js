const path = require('path');
const { FileStorage } = require('../storage/fileStorage');
const { hashPassword, sha256 } = require('../utils/crypto');
const { computeNoticeDeadline } = require('../services/lifecycleService');
const { DEFAULT_SETTINGS } = require('../config');

async function seedIfEmpty(storage) {
  const existingUsers = storage.listJsonDirSync('users');
  if (existingUsers.length > 0) {
    return false;
  }

  const now = new Date().toISOString();

  // 1. Seed Users across all 6 BRD roles
  const users = [
    {
      id: 'usr_admin',
      name: 'Arjun Mehta',
      email: 'admin@company.in',
      passwordHash: hashPassword('Admin@123'),
      role: 'Admin',
      department: 'IT',
      entity: 'Apex Technologies Pvt Ltd',
      status: 'Active',
      failedLoginAttempts: 0,
      lockedUntil: null,
      createdAt: now
    },
    {
      id: 'usr_legal',
      name: 'Priya Nair',
      email: 'legal@company.in',
      passwordHash: hashPassword('Legal@123'),
      role: 'Legal',
      department: 'Legal',
      entity: 'Apex Technologies Pvt Ltd',
      status: 'Active',
      failedLoginAttempts: 0,
      lockedUntil: null,
      createdAt: now
    },
    {
      id: 'usr_requester',
      name: 'Rohan Sharma',
      email: 'sales@company.in',
      passwordHash: hashPassword('Sales@123'),
      role: 'Requester',
      department: 'Sales',
      entity: 'Apex Technologies Pvt Ltd',
      status: 'Active',
      failedLoginAttempts: 0,
      lockedUntil: null,
      createdAt: now
    },
    {
      id: 'usr_approver_fin',
      name: 'Kavita Iyer',
      email: 'finance@company.in',
      passwordHash: hashPassword('Finance@123'),
      role: 'Approver',
      department: 'Finance',
      entity: 'Apex Technologies Pvt Ltd',
      status: 'Active',
      failedLoginAttempts: 0,
      lockedUntil: null,
      createdAt: now
    },
    {
      id: 'usr_approver_cfo',
      name: 'Vikram Deshmukh',
      email: 'cfo@company.in',
      passwordHash: hashPassword('Cfo@1234'),
      role: 'Approver',
      department: 'Management',
      entity: 'Apex Technologies Pvt Ltd',
      status: 'Active',
      failedLoginAttempts: 0,
      lockedUntil: null,
      createdAt: now
    },
    {
      id: 'usr_viewer',
      name: 'Neha Kulkarni',
      email: 'viewer@company.in',
      passwordHash: hashPassword('Viewer@123'),
      role: 'Viewer',
      department: 'Sales',
      entity: 'Apex Technologies Pvt Ltd',
      status: 'Active',
      failedLoginAttempts: 0,
      lockedUntil: null,
      createdAt: now
    },
    {
      id: 'usr_auditor',
      name: 'Suresh Verma',
      email: 'auditor@company.in',
      passwordHash: hashPassword('Auditor@123'),
      role: 'Auditor',
      department: 'Compliance',
      entity: 'Apex Technologies Pvt Ltd',
      status: 'Active',
      failedLoginAttempts: 0,
      lockedUntil: null,
      createdAt: now
    }
  ];

  for (const u of users) {
    await storage.writeJson(`users/${u.id}.json`, u);
  }

  // 2. Seed Masters
  await storage.writeJson('masters/catalog.json', {
    contractTypes: ['MSA', 'NDA', 'SOW', 'SaaS Subscription', 'Vendor Agreement', 'Lease Agreement', 'Employment'],
    departments: ['Sales', 'Procurement', 'HR', 'IT', 'Finance', 'Operations', 'Legal', 'Management'],
    entities: ['Apex Technologies Pvt Ltd', 'Apex Cloud Services India LLP'],
    currencies: ['INR', 'USD', 'EUR', 'GBP'],
    statesStampDuty: [
      { state: 'Maharashtra', code: 'MH', standardRatePercent: 0.2, minDutyInr: 100, notes: 'Maharashtra Stamp Act Art. 5(h)' },
      { state: 'Karnataka', code: 'KA', standardRatePercent: 0.1, minDutyInr: 200, notes: 'Karnataka Stamp Act Art. 5(j)' },
      { state: 'Delhi', code: 'DL', standardRatePercent: 0.1, minDutyInr: 100, notes: 'Indian Stamp (Delhi Amendment) Act' },
      { state: 'Tamil Nadu', code: 'TN', standardRatePercent: 0.1, minDutyInr: 100, notes: 'Tamil Nadu Stamp Duty Schedule' },
      { state: 'Gujarat', code: 'GJ', standardRatePercent: 0.15, minDutyInr: 300, notes: 'Gujarat Stamp Act' },
      { state: 'Telangana', code: 'TS', standardRatePercent: 0.15, minDutyInr: 200, notes: 'Telangana Stamp Act' }
    ]
  });

  await storage.writeJson('settings/system.json', DEFAULT_SETTINGS);

  // 3. Seed Counterparties
  const counterparties = [
    {
      id: 'cp_infosys_vendor',
      name: 'Sahyadri Cloud Systems Pvt Ltd',
      type: 'Vendor',
      gstin: '27AABCS1429B1Z5',
      pan: 'AABCS1429B',
      msmeFlag: true,
      udyamNumber: 'UDYAM-MH-26-0045123',
      state: 'Maharashtra',
      country: 'India',
      address: 'Baner Road, Pune, Maharashtra 411045',
      contactName: 'Anil Joshi',
      contactEmail: 'anil@sahyadricloud.in',
      contactPhone: '+91-9820011223',
      status: 'Active',
      createdAt: now
    },
    {
      id: 'cp_bharat_logistics',
      name: 'Bharat Freight & Logistics Ltd',
      type: 'Vendor',
      gstin: '29AAACB5343E1Z8',
      pan: 'AAACB5343E',
      msmeFlag: false,
      udyamNumber: '',
      state: 'Karnataka',
      country: 'India',
      address: 'MG Road, Bengaluru, Karnataka 560001',
      contactName: 'Deepak Rao',
      contactEmail: 'contracts@bharatfreight.in',
      contactPhone: '+91-9845099887',
      status: 'Active',
      createdAt: now
    },
    {
      id: 'cp_nova_retail',
      name: 'Nova Retail Enterprises Pvt Ltd',
      type: 'Customer',
      gstin: '07AAACN2050F1Z2',
      pan: 'AAACN2050F',
      msmeFlag: false,
      udyamNumber: '',
      state: 'Delhi',
      country: 'India',
      address: 'Connaught Place, New Delhi 110001',
      contactName: 'Meera Kapoor',
      contactEmail: 'legal@novaretail.in',
      contactPhone: '+91-9811044556',
      status: 'Active',
      createdAt: now
    }
  ];
  for (const cp of counterparties) {
    await storage.writeJson(`counterparties/${cp.id}.json`, cp);
  }

  // 4. Seed Templates & Clauses
  const templates = [
    {
      id: 'tpl_nda_std',
      name: 'Mutual Non-Disclosure Agreement (India)',
      category: 'NDA',
      version: '2.1',
      effectiveDate: '2026-01-01',
      status: 'Published',
      body: `MUTUAL NON-DISCLOSURE AGREEMENT\n\nThis Mutual Non-Disclosure Agreement ("Agreement") is entered into on {{start_date}} by and between {{entity}} ("Company") and {{counterparty_name}} (PAN: {{counterparty_pan}}, GSTIN: {{counterparty_gstin}}) ("Counterparty").\n\n1. Purpose: {{description}}\n2. Term: This Agreement shall remain in effect from {{start_date}} until {{end_date}}.\n3. Governing Law & Jurisdiction: Governed by the laws of India, with exclusive jurisdiction at {{jurisdiction}} and arbitration seat at {{arbitration_seat}}.\n\nSigned for {{entity}} and {{counterparty_name}}.`,
      createdAt: now
    },
    {
      id: 'tpl_msa_std',
      name: 'Master Services Agreement (Standard)',
      category: 'MSA',
      version: '3.0',
      effectiveDate: '2026-02-15',
      status: 'Published',
      body: `MASTER SERVICES AGREEMENT\n\nReference: {{reference_id}}\nEntity: {{entity}}\nCounterparty: {{counterparty_name}} (GSTIN: {{counterparty_gstin}}, PAN: {{counterparty_pan}})\nCommercial Value: {{currency}} {{value}}\nTerm: {{start_date}} to {{end_date}} (Notice Period: {{notice_period_days}} days)\n\nScope & Deliverables:\n{{description}}\n\nGoverning Law: {{governing_law}} | Seat of Arbitration: {{arbitration_seat}}`,
      createdAt: now
    }
  ];
  for (const t of templates) {
    await storage.writeJson(`templates/${t.id}.json`, t);
  }

  const clauses = [
    {
      id: 'cls_limitation_liability',
      name: 'Limitation of Liability (12-Month Cap)',
      category: 'Liability',
      riskTag: 'Medium',
      version: '1.2',
      effectiveDate: '2026-01-01',
      approvedText: 'Neither party shall be liable for indirect or consequential damages; aggregate liability is capped at fees paid in the preceding 12 months.',
      fallbackText: 'Aggregate liability capped at 2x annual contract value or INR 50,00,000, whichever is higher, with carve-outs for IP indemnity and confidentiality.',
      status: 'Published'
    },
    {
      id: 'cls_dpdp_privacy',
      name: 'DPDP Act 2023 Data Processing Clause',
      category: 'Data Privacy',
      riskTag: 'High',
      version: '1.0',
      effectiveDate: '2026-03-01',
      approvedText: 'Processor shall process Personal Data strictly per Data Fiduciary instructions and maintain reasonable security safeguards under the Digital Personal Data Protection Act, 2023.',
      fallbackText: 'Include explicit 72-hour breach notification SLA and deletion certification within 30 days of contract expiry.',
      status: 'Published'
    },
    {
      id: 'cls_msme_payment',
      name: 'MSMED Act 45-Day Payment Term',
      category: 'Payment',
      riskTag: 'Low',
      version: '1.0',
      effectiveDate: '2026-01-01',
      approvedText: 'Undisputed invoices from Udyam-registered MSME suppliers shall be settled within 45 days of acceptance.',
      fallbackText: 'Net 30 days from receipt of tax-compliant GST invoice.',
      status: 'Published'
    }
  ];
  for (const c of clauses) {
    await storage.writeJson(`clauses/${c.id}.json`, c);
  }

  // 5. Seed Workflow Rules (BR-01)
  const workflows = [
    {
      id: 'wf_high_value',
      name: 'High Value (> ₹1 Crore)',
      priority: 30,
      minValue: 10000001,
      maxValue: 0,
      contractTypes: [],
      departments: [],
      active: true,
      steps: [
        { stepOrder: 1, mode: 'sequential', label: 'Legal Review', approverRole: 'Legal', slaHours: 48 },
        { stepOrder: 2, mode: 'sequential', label: 'Finance Head Approval', approverUserId: 'usr_approver_fin', approverRole: 'Approver', slaHours: 48 },
        { stepOrder: 3, mode: 'sequential', label: 'CFO Sign-off', approverUserId: 'usr_approver_cfo', approverRole: 'Approver', slaHours: 72 }
      ]
    },
    {
      id: 'wf_mid_value',
      name: 'Mid Value (₹10 Lakh – ₹1 Crore)',
      priority: 20,
      minValue: 1000001,
      maxValue: 10000000,
      contractTypes: [],
      departments: [],
      active: true,
      steps: [
        { stepOrder: 1, mode: 'sequential', label: 'Legal Review', approverRole: 'Legal', slaHours: 48 },
        { stepOrder: 2, mode: 'sequential', label: 'Finance Head Approval', approverUserId: 'usr_approver_fin', approverRole: 'Approver', slaHours: 48 }
      ]
    },
    {
      id: 'wf_standard',
      name: 'Standard Approval (Up to ₹10 Lakh)',
      priority: 10,
      isDefault: true,
      minValue: 0,
      maxValue: 1000000,
      contractTypes: [],
      departments: [],
      active: true,
      steps: [
        { stepOrder: 1, mode: 'sequential', label: 'Legal Review', approverRole: 'Legal', slaHours: 24 },
        { stepOrder: 2, mode: 'sequential', label: 'Finance Approval', approverUserId: 'usr_approver_fin', approverRole: 'Approver', slaHours: 48 }
      ]
    }
  ];
  for (const w of workflows) {
    await storage.writeJson(`workflows/${w.id}.json`, w);
  }

  // 6. Seed Sample Contracts across lifecycle stages
  const addDaysIso = (offset) => {
    const d = new Date();
    d.setUTCDate(d.getUTCDate() + offset);
    return d.toISOString().slice(0, 10);
  };

  const sampleContracts = [
    {
      id: 'cnt_001',
      referenceId: 'CMS-2026-0001',
      title: 'Cloud Infrastructure Hosting MSA',
      type: 'MSA',
      status: 'Expiring',
      counterpartyId: 'cp_infosys_vendor',
      value: 2400000,
      currency: 'INR',
      startDate: addDaysIso(-320),
      endDate: addDaysIso(45),
      renewalType: 'Auto-renew',
      renewalTermMonths: 12,
      noticePeriodDays: 30,
      noticeDeadlineDate: computeNoticeDeadline(addDaysIso(45), 30),
      ownerId: 'usr_legal',
      requesterId: 'usr_requester',
      department: 'IT',
      entity: 'Apex Technologies Pvt Ltd',
      confidentiality: 'Standard',
      confidentialUsers: [],
      governingLaw: 'Laws of India',
      jurisdiction: 'Pune, Maharashtra',
      arbitrationSeat: 'Pune',
      stampApplicable: 'Applicable',
      stampDetails: { state: 'Maharashtra', amount: 4800, certificateNumber: 'IN-MH4598230112V', stampDate: addDaysIso(-322) },
      executionDate: addDaysIso(-321),
      effectiveDate: addDaysIso(-320),
      internalSignatory: 'Priya Nair (Head of Legal)',
      counterpartySignatory: 'Anil Joshi (Director)',
      signingMode: 'eSign',
      personalDataFlag: true,
      dpaAttached: true,
      description: 'Dedicated cloud hosting and disaster recovery infrastructure with 99.95% SLA.',
      finalVersionId: 'ver_001_2',
      signedVersionId: 'ver_001_2',
      archived: false,
      legalHold: false,
      createdAt: now,
      updatedAt: now
    },
    {
      id: 'cnt_002',
      referenceId: 'CMS-2026-0002',
      title: 'Pan-India Freight & Warehousing Agreement',
      type: 'Vendor Agreement',
      status: 'In Approval',
      counterpartyId: 'cp_bharat_logistics',
      value: 14500000,
      currency: 'INR',
      startDate: addDaysIso(15),
      endDate: addDaysIso(380),
      renewalType: 'Fixed',
      renewalTermMonths: 0,
      noticePeriodDays: 60,
      noticeDeadlineDate: computeNoticeDeadline(addDaysIso(380), 60),
      ownerId: 'usr_legal',
      requesterId: 'usr_requester',
      department: 'Operations',
      entity: 'Apex Technologies Pvt Ltd',
      confidentiality: 'Standard',
      confidentialUsers: [],
      governingLaw: 'Laws of India',
      jurisdiction: 'Bengaluru, Karnataka',
      arbitrationSeat: 'Bengaluru',
      stampApplicable: 'Applicable',
      stampDetails: null,
      personalDataFlag: false,
      dpaAttached: false,
      description: 'Annual logistics and cold-chain warehouse contract across 6 hubs.',
      finalVersionId: 'ver_002_1',
      archived: false,
      legalHold: false,
      createdAt: now,
      updatedAt: now
    },
    {
      id: 'cnt_003',
      referenceId: 'CMS-2026-0003',
      title: 'Enterprise SaaS License & Support SOW',
      type: 'SOW',
      status: 'Executed (Active)',
      counterpartyId: 'cp_nova_retail',
      value: 4500000,
      currency: 'INR',
      startDate: addDaysIso(-90),
      endDate: addDaysIso(275),
      renewalType: 'Fixed',
      renewalTermMonths: 12,
      noticePeriodDays: 45,
      noticeDeadlineDate: computeNoticeDeadline(addDaysIso(275), 45),
      ownerId: 'usr_legal',
      requesterId: 'usr_requester',
      department: 'Sales',
      entity: 'Apex Technologies Pvt Ltd',
      confidentiality: 'Restricted',
      confidentialUsers: [],
      governingLaw: 'Laws of India',
      jurisdiction: 'New Delhi',
      arbitrationSeat: 'New Delhi',
      stampApplicable: 'Applicable',
      stampDetails: { state: 'Delhi', amount: 1000, certificateNumber: 'IN-DL7731098422W', stampDate: addDaysIso(-91) },
      executionDate: addDaysIso(-90),
      effectiveDate: addDaysIso(-90),
      internalSignatory: 'Vikram Deshmukh (CFO)',
      counterpartySignatory: 'Meera Kapoor (VP Commercial)',
      signingMode: 'Wet-ink/Scan',
      personalDataFlag: true,
      dpaAttached: true,
      description: 'Multi-store POS analytics subscription and implementation SOW.',
      finalVersionId: 'ver_003_1',
      signedVersionId: 'ver_003_1',
      archived: false,
      legalHold: false,
      createdAt: now,
      updatedAt: now
    },
    {
      id: 'cnt_004',
      referenceId: 'CMS-2026-0004',
      title: 'Strategic Partnership NDA',
      type: 'NDA',
      status: 'In Review and Negotiation',
      counterpartyId: 'cp_nova_retail',
      value: 0,
      currency: 'INR',
      startDate: addDaysIso(5),
      endDate: addDaysIso(735),
      renewalType: 'Fixed',
      noticePeriodDays: 30,
      noticeDeadlineDate: computeNoticeDeadline(addDaysIso(735), 30),
      ownerId: 'usr_legal',
      requesterId: 'usr_requester',
      department: 'Sales',
      entity: 'Apex Technologies Pvt Ltd',
      confidentiality: 'Confidential',
      confidentialUsers: ['usr_legal', 'usr_requester', 'usr_approver_cfo'],
      governingLaw: 'Laws of India',
      jurisdiction: 'Mumbai, Maharashtra',
      arbitrationSeat: 'Mumbai',
      stampApplicable: 'Exempt',
      stampExemptionReason: 'Non-monetary mutual NDA executed electronically',
      personalDataFlag: false,
      dpaAttached: false,
      description: 'Confidential discussions on co-branded loyalty platform.',
      finalVersionId: null,
      archived: false,
      legalHold: false,
      createdAt: now,
      updatedAt: now
    }
  ];

  // Update sequence counter to match 0004
  await storage.writeJson('masters/sequence.json', { year: new Date().getFullYear(), counter: 4 });

  for (const c of sampleContracts) {
    await storage.writeJson(`contracts/${c.id}/contract.json`, c);

    // Sample document file for search & download
    const docBody = Buffer.from(
      `CONTRACT DOCUMENT: ${c.referenceId}\nTitle: ${c.title}\nType: ${c.type}\nValue: ${c.currency} ${c.value}\nGoverning Law: ${c.governingLaw}\nArbitration Seat: ${c.arbitrationSeat}\n\n${c.description}\n`
    );
    const fileRel = `contracts/${c.id}/versions/${c.id}_v1.txt`;
    const txtRel = `contracts/${c.id}/versions/${c.id}_v1.extracted.txt`;
    await storage.writeBinaryFile(fileRel, docBody);
    await storage.writeBinaryFile(txtRel, docBody);

    const ver = {
      id: c.finalVersionId || `ver_${c.id}_1`,
      versionNumber: 1,
      stage: c.status.startsWith('Executed') || c.status === 'Expiring' ? 'Executed' : 'Final for Approval',
      filename: `${c.referenceId}_Agreement.txt`,
      storedPath: fileRel,
      extractedTextPath: txtRel,
      mimeType: 'text/plain',
      sizeBytes: docBody.length,
      sha256: sha256(docBody),
      ocrPending: false,
      locked: Boolean(c.finalVersionId),
      uploadedBy: 'usr_legal',
      uploadedByName: 'Priya Nair',
      changeNote: 'Initial agreed draft',
      uploadedAt: now
    };
    await storage.writeJson(`contracts/${c.id}/versions.json`, [ver]);

    await storage.writeJson(`contracts/${c.id}/comments.json`, [
      {
        id: `cmt_${c.id}_1`,
        authorId: 'usr_legal',
        authorName: 'Priya Nair',
        text: 'Reviewed Indian governing law, arbitration seat and liability cap.',
        isExternal: false,
        createdAt: now
      }
    ]);

    if (c.id === 'cnt_002') {
      await storage.writeJson(`contracts/${c.id}/approvals.json`, {
        activeRun: {
          id: 'aprun_seed_2',
          ruleId: 'wf_high_value',
          ruleName: 'High Value (> ₹1 Crore)',
          startedBy: 'usr_legal',
          startedAt: now,
          status: 'In Progress',
          steps: [
            {
              id: 'step_seed_1',
              stepOrder: 1,
              mode: 'sequential',
              label: 'Legal Review',
              approverId: 'usr_legal',
              approverName: 'Priya Nair',
              approverEmail: 'legal@company.in',
              approverRole: 'Legal',
              status: 'approved',
              decision: 'Approved',
              comment: 'Commercial & indemnity clauses verified.',
              assignedAt: now,
              decidedAt: now
            },
            {
              id: 'step_seed_2',
              stepOrder: 2,
              mode: 'sequential',
              label: 'Finance Head Approval',
              approverId: 'usr_approver_fin',
              approverName: 'Kavita Iyer',
              approverEmail: 'finance@company.in',
              approverRole: 'Approver',
              slaHours: 48,
              status: 'pending',
              decision: null,
              comment: '',
              assignedAt: now,
              decidedAt: null
            },
            {
              id: 'step_seed_3',
              stepOrder: 3,
              mode: 'sequential',
              label: 'CFO Sign-off',
              approverId: 'usr_approver_cfo',
              approverName: 'Vikram Deshmukh',
              approverEmail: 'cfo@company.in',
              approverRole: 'Approver',
              slaHours: 72,
              status: 'waiting',
              decision: null,
              comment: '',
              assignedAt: null,
              decidedAt: null
            }
          ]
        },
        history: []
      });
    } else {
      await storage.writeJson(`contracts/${c.id}/approvals.json`, { activeRun: null, history: [] });
    }

    await storage.writeJson(
      `contracts/${c.id}/obligations.json`,
      c.id === 'cnt_001'
        ? [
            {
              id: 'obl_001',
              description: 'Quarterly SLA uptime & DR drill certificate submission',
              ownerId: 'usr_requester',
              ownerName: 'Rohan Sharma',
              dueDate: addDaysIso(15),
              recurrence: 'Quarterly',
              status: 'Pending'
            }
          ]
        : []
    );

    await storage.appendAuditEntry({
      userId: 'usr_admin',
      userEmail: 'admin@company.in',
      action: 'SEED_CONTRACT_CREATED',
      recordType: 'Contract',
      recordId: c.id,
      after: { referenceId: c.referenceId, status: c.status }
    });
  }

  return true;
}

if (require.main === module) {
  const storage = new FileStorage();
  seedIfEmpty(storage)
    .then((seeded) => {
      console.log(seeded ? 'Seeded CMS data successfully.' : 'CMS data already exists; skipping seed.');
    })
    .catch((err) => {
      console.error('Seed error:', err);
      process.exit(1);
    });
}

module.exports = { seedIfEmpty };
