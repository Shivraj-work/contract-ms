document.addEventListener('alpine:init', () => {
  Alpine.data('cmsApp', () => ({
    // Auth & Shell State
    loading: true,
    user: null,
    page: 'dashboard',
    mobileMenuOpen: false,
    notifOpen: false,
    toast: { show: false, type: 'success', message: '' },

    // Login & Reset State
    loginForm: { email: '', password: '' },
    loginError: '',
    showResetModal: false,
    resetForm: { email: '', token: '', newPassword: '', demoToken: '' },

    // Reference Data
    masters: { contractTypes: [], departments: [], entities: [], currencies: ['INR'], statesStampDuty: [] },
    users: [],
    counterparties: [],
    templates: [],
    clauses: [],
    workflows: [],
    delegations: [],
    notifications: [],
    unreadCount: 0,

    // Dashboard & Reports
    dashboard: { totalVisible: 0, activeTotalValue: 0, myPendingApprovals: 0, byStatus: {}, byType: {}, expiringSoon: [] },
    complianceExceptions: [],
    counterpartyExposure: [],
    auditEntries: [],
    auditVerification: null,

    // Repository & Search
    contracts: [],
    filters: { q: '', status: '', type: '', department: '', includeArchived: false },
    savedViews: [
      { label: 'All Active', status: 'Executed (Active)', q: '' },
      { label: 'Expiring Soon', status: 'Expiring', q: '' },
      { label: 'In Approval', status: 'In Approval', q: '' },
      { label: 'Negotiation', status: 'In Review and Negotiation', q: '' }
    ],

    // New Request Form
    intake: {},
    duplicateWarning: null,
    templatePreview: '',

    // Contract Detail Workspace
    detailTab: 'overview',
    selectedContract: null, // { contract, counterparty, versions, comments, approvals, obligations, relatedContracts, auditEntries }
    editMode: false,
    editForm: {},
    versionUpload: { stage: 'Draft', changeNote: '', file: null },
    diffSelection: { v1: '', v2: '' },
    diffResult: null,
    newComment: { text: '', isExternal: false },
    newObligation: { description: '', dueDate: '', recurrence: 'One-time' },

    // Modals
    executeModal: {
      open: false,
      executionDate: '',
      effectiveDate: '',
      internalSignatory: '',
      counterpartySignatory: '',
      signingMode: 'eSign',
      stampApplicable: 'Applicable',
      stampState: 'Maharashtra',
      stampAmount: '',
      stampCertificateNumber: '',
      stampExemptionReason: '',
      file: null
    },
    decisionModal: { open: false, contractId: '', stepId: '', title: '', decision: 'approve', comment: '' },
    renewModal: { open: false, newStartDate: '', newEndDate: '', newValue: '', notes: '' },
    terminateModal: { open: false, terminationDate: '', reason: '', settlementNotes: '' },
    archiveModal: { open: false, reason: '' },
    offboardModal: { open: false, userId: '', userName: '', reassignToUserId: '' },

    // Approvals Queue
    approvalsQueue: { myPending: [], allPending: [] },

    // Legacy Import
    importForm: { csvFile: null, bundleZip: null, dryRun: true },
    importReport: null,

    // Admin Forms
    newUserForm: { name: '', email: '', password: '', role: 'Requester', department: 'Sales', entity: 'Apex Technologies Pvt Ltd' },
    newCounterpartyForm: { name: '', type: 'Vendor', gstin: '', pan: '', msmeFlag: false, udyamNumber: '', state: 'Maharashtra', contactName: '', contactEmail: '' },
    newTemplateForm: { name: '', category: 'MSA', version: '1.0', body: '' },
    newClauseForm: { name: '', category: 'Liability', riskTag: 'Medium', approvedText: '', fallbackText: '' },
    newDelegationForm: { delegateId: '', startDate: '', endDate: '' },
    settingsForm: null,

    async init() {
      this.resetIntakeForm();
      await this.checkAuth();
    },

    showToast(message, type = 'success') {
      this.toast = { show: true, type, message };
      setTimeout(() => {
        this.toast.show = false;
      }, 4200);
    },

    async api(url, options = {}) {
      const opts = { credentials: 'same-origin', ...options };
      if (opts.body && !(opts.body instanceof FormData) && typeof opts.body === 'object') {
        opts.headers = { 'Content-Type': 'application/json', ...(opts.headers || {}) };
        opts.body = JSON.stringify(opts.body);
      }
      const res = await fetch(url, opts);
      const isJson = (res.headers.get('content-type') || '').includes('application/json');
      const data = isJson ? await res.json() : null;
      if (!res.ok) {
        throw new Error((data && data.error) || `Request failed (${res.status})`);
      }
      return data;
    },

    async checkAuth() {
      this.loading = true;
      try {
        const res = await this.api('/api/auth/me');
        this.user = res.user;
        this.unreadCount = res.unreadNotifications || 0;
        await this.loadInitialData();
      } catch {
        this.user = null;
      } finally {
        this.loading = false;
      }
    },

    async login(emailOverride = null, passwordOverride = null) {
      this.loginError = '';
      try {
        const payload = {
          email: emailOverride || this.loginForm.email,
          password: passwordOverride || this.loginForm.password
        };
        const res = await this.api('/api/auth/login', { method: 'POST', body: payload });
        this.user = res.user;
        this.loginForm = { email: '', password: '' };
        await this.loadInitialData();
        this.page = 'dashboard';
        this.showToast(`Signed in as ${this.user.name} (${this.user.role})`);
      } catch (err) {
        this.loginError = err.message;
      }
    },

    async logout() {
      await this.api('/api/auth/logout', { method: 'POST' });
      this.user = null;
      this.selectedContract = null;
      this.page = 'dashboard';
    },

    async requestPasswordReset() {
      try {
        const res = await this.api('/api/auth/forgot-password', {
          method: 'POST',
          body: { email: this.resetForm.email }
        });
        this.resetForm.demoToken = res.demoResetToken || '';
        this.resetForm.token = res.demoResetToken || '';
        this.showToast(res.message);
      } catch (err) {
        this.showToast(err.message, 'error');
      }
    },

    async confirmPasswordReset() {
      try {
        await this.api('/api/auth/reset-password', {
          method: 'POST',
          body: { token: this.resetForm.token, newPassword: this.resetForm.newPassword }
        });
        this.showResetModal = false;
        this.resetForm = { email: '', token: '', newPassword: '', demoToken: '' };
        this.showToast('Password updated. You can now sign in.');
      } catch (err) {
        this.showToast(err.message, 'error');
      }
    },

    async loadInitialData() {
      const [mastersRes, usersRes, cpRes, tplRes, clsRes, wfRes, ntfRes] = await Promise.all([
        this.api('/api/masters'),
        this.api('/api/users'),
        this.api('/api/counterparties'),
        this.api('/api/templates'),
        this.api('/api/clauses'),
        this.api('/api/workflows'),
        this.api('/api/notifications')
      ]);
      this.masters = mastersRes.masters || {};
      this.users = usersRes.users || [];
      this.counterparties = cpRes.counterparties || [];
      this.templates = tplRes.templates || [];
      this.clauses = clsRes.clauses || [];
      this.workflows = wfRes.workflows || [];
      this.notifications = ntfRes.notifications || [];
      this.unreadCount = this.notifications.filter((n) => !n.read).length;

      await Promise.all([this.loadDashboard(), this.loadContracts(), this.loadApprovals()]);
    },

    async navigate(targetPage) {
      this.page = targetPage;
      this.mobileMenuOpen = false;
      if (targetPage === 'dashboard') await this.loadDashboard();
      if (targetPage === 'repository') await this.loadContracts();
      if (targetPage === 'approvals') await this.loadApprovals();
      if (targetPage === 'reports') await this.loadReports();
      if (targetPage === 'admin') await this.loadAdminData();
    },

    async loadDashboard() {
      this.dashboard = await this.api('/api/reports/dashboard');
    },

    async loadContracts() {
      const params = new URLSearchParams();
      if (this.filters.q) params.set('q', this.filters.q);
      if (this.filters.status) params.set('status', this.filters.status);
      if (this.filters.type) params.set('type', this.filters.type);
      if (this.filters.department) params.set('department', this.filters.department);
      if (this.filters.includeArchived) params.set('includeArchived', 'true');
      const res = await this.api(`/api/contracts?${params.toString()}`);
      this.contracts = res.contracts || [];
    },

    applySavedView(v) {
      this.filters.status = v.status || '';
      this.filters.q = v.q || '';
      this.loadContracts();
    },

    async loadApprovals() {
      this.approvalsQueue = await this.api('/api/approvals/pending');
    },

    async loadReports() {
      const [comp, exp] = await Promise.all([
        this.api('/api/reports/compliance'),
        this.api('/api/reports/counterparty-exposure')
      ]);
      this.complianceExceptions = comp.exceptions || [];
      this.counterpartyExposure = exp.exposure || [];
    },

    async loadAdminData() {
      const [usersRes, delRes] = await Promise.all([
        this.api('/api/users'),
        this.api('/api/delegations')
      ]);
      this.users = usersRes.users || [];
      this.delegations = delRes.delegations || [];
      if (this.user.role === 'Admin') {
        const sRes = await this.api('/api/settings');
        this.settingsForm = sRes.settings;
      }
      if (this.user.role === 'Admin' || this.user.role === 'Auditor') {
        const [audRes, verRes] = await Promise.all([
          this.api('/api/audit?limit=100'),
          this.api('/api/audit/verify')
        ]);
        this.auditEntries = audRes.entries || [];
        this.auditVerification = verRes.verification;
      }
    },

    resetIntakeForm() {
      const today = new Date().toISOString().slice(0, 10);
      this.intake = {
        title: '',
        type: 'MSA',
        counterpartyId: '',
        value: '',
        currency: 'INR',
        startDate: today,
        endDate: '',
        renewalType: 'Fixed',
        noticePeriodDays: 30,
        department: this.user?.department || 'Sales',
        entity: this.user?.entity || 'Apex Technologies Pvt Ltd',
        urgency: 'Normal',
        confidentiality: 'Standard',
        governingLaw: 'Laws of India',
        jurisdiction: 'Mumbai, Maharashtra',
        arbitrationSeat: 'Mumbai',
        stampApplicable: 'Applicable',
        personalDataFlag: false,
        dpaAttached: false,
        description: '',
        templateId: '',
        confirmDuplicate: false
      };
      this.duplicateWarning = null;
      this.templatePreview = '';
    },

    async renderTemplatePreview() {
      if (!this.intake.templateId) {
        this.templatePreview = '';
        return;
      }
      const cp = this.counterparties.find((c) => c.id === this.intake.counterpartyId);
      const res = await this.api(`/api/templates/${this.intake.templateId}/render`, {
        method: 'POST',
        body: {
          fields: {
            reference_id: 'DRAFT',
            entity: this.intake.entity,
            counterparty_name: cp?.name || '[Counterparty]',
            counterparty_pan: cp?.pan || '[PAN]',
            counterparty_gstin: cp?.gstin || '[GSTIN]',
            currency: this.intake.currency,
            value: this.intake.value || '0',
            start_date: this.intake.startDate,
            end_date: this.intake.endDate || '[End Date]',
            notice_period_days: this.intake.noticePeriodDays,
            governing_law: this.intake.governingLaw,
            jurisdiction: this.intake.jurisdiction,
            arbitration_seat: this.intake.arbitrationSeat,
            description: this.intake.description || '[Scope]'
          }
        }
      });
      this.templatePreview = res.renderedText;
    },

    downloadTemplateDraft() {
      if (!this.templatePreview) return;
      const blob = new Blob([this.templatePreview], { type: 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${(this.intake.title || 'contract_draft').replace(/\s+/g, '_')}.txt`;
      a.click();
      URL.revokeObjectURL(url);
    },

    async submitIntake(isDraft = false) {
      try {
        const res = await this.api('/api/contracts', {
          method: 'POST',
          body: { ...this.intake, isDraft }
        });
        if (res.duplicateWarning && !this.intake.confirmDuplicate) {
          this.duplicateWarning = res.duplicateWarning;
        }
        this.showToast(
          isDraft
            ? `Saved draft ${res.contract.referenceId}`
            : `Submitted request ${res.contract.referenceId}`
        );
        this.resetIntakeForm();
        await this.openContract(res.contract.id);
      } catch (err) {
        this.showToast(err.message, 'error');
      }
    },

    async openContract(id) {
      try {
        this.selectedContract = await this.api(`/api/contracts/${id}`);
        this.detailTab = 'overview';
        this.editMode = false;
        this.diffResult = null;
        this.page = 'detail';
      } catch (err) {
        this.showToast(err.message, 'error');
      }
    },

    startEditContract() {
      const c = this.selectedContract.contract;
      this.editForm = {
        title: c.title,
        type: c.type,
        value: c.value,
        currency: c.currency,
        startDate: c.startDate,
        endDate: c.endDate,
        noticePeriodDays: c.noticePeriodDays,
        renewalType: c.renewalType,
        department: c.department,
        confidentiality: c.confidentiality,
        governingLaw: c.governingLaw,
        jurisdiction: c.jurisdiction,
        arbitrationSeat: c.arbitrationSeat,
        personalDataFlag: c.personalDataFlag,
        dpaAttached: c.dpaAttached,
        description: c.description,
        expectedVersion: c.recordVersion
      };
      this.editMode = true;
    },

    async saveContractEdit() {
      try {
        const id = this.selectedContract.contract.id;
        const res = await this.api(`/api/contracts/${id}`, { method: 'PATCH', body: this.editForm });
        this.editMode = false;
        await this.openContract(id);
        this.showToast(
          res.approvalsInvalidated
            ? 'Saved changes. Active approvals were invalidated per BR-10.'
            : 'Contract metadata updated.'
        );
      } catch (err) {
        this.showToast(err.message, 'error');
      }
    },

    async advanceStage(status) {
      try {
        const id = this.selectedContract.contract.id;
        await this.api(`/api/contracts/${id}/advance-stage`, { method: 'POST', body: { status } });
        await this.openContract(id);
        this.showToast(`Moved to ${status}`);
      } catch (err) {
        this.showToast(err.message, 'error');
      }
    },

    async submitDraftRequest() {
      try {
        const id = this.selectedContract.contract.id;
        await this.api(`/api/contracts/${id}/submit`, { method: 'POST' });
        await this.openContract(id);
        this.showToast('Draft submitted.');
      } catch (err) {
        this.showToast(err.message, 'error');
      }
    },

    async cancelContract() {
      const reason = prompt('Enter mandatory cancellation reason:');
      if (!reason) return;
      try {
        const id = this.selectedContract.contract.id;
        await this.api(`/api/contracts/${id}/cancel`, { method: 'POST', body: { reason } });
        await this.openContract(id);
        this.showToast('Contract cancelled.');
      } catch (err) {
        this.showToast(err.message, 'error');
      }
    },

    async uploadVersion() {
      if (!this.versionUpload.file) {
        return this.showToast('Please choose a file to upload.', 'error');
      }
      try {
        const id = this.selectedContract.contract.id;
        const fd = new FormData();
        fd.append('file', this.versionUpload.file);
        fd.append('stage', this.versionUpload.stage);
        fd.append('changeNote', this.versionUpload.changeNote || 'Uploaded draft');
        const res = await this.api(`/api/contracts/${id}/versions`, { method: 'POST', body: fd });
        this.versionUpload = { stage: 'Draft', changeNote: '', file: null };
        await this.openContract(id);
        this.detailTab = 'versions';
        this.showToast(
          res.approvalsInvalidated
            ? 'New version uploaded; prior approvals invalidated (BR-10).'
            : `Uploaded v${res.version.versionNumber}`
        );
      } catch (err) {
        this.showToast(err.message, 'error');
      }
    },

    async lockFinalVersion(versionId) {
      try {
        const id = this.selectedContract.contract.id;
        await this.api(`/api/contracts/${id}/versions/${versionId}/lock`, { method: 'POST' });
        await this.openContract(id);
        this.detailTab = 'versions';
        this.showToast('Version locked as Final for Approval.');
      } catch (err) {
        this.showToast(err.message, 'error');
      }
    },

    async compareVersions() {
      if (!this.diffSelection.v1 || !this.diffSelection.v2) return;
      try {
        const id = this.selectedContract.contract.id;
        this.diffResult = await this.api(
          `/api/contracts/${id}/versions/diff?v1=${this.diffSelection.v1}&v2=${this.diffSelection.v2}`
        );
      } catch (err) {
        this.showToast(err.message, 'error');
      }
    },

    async addComment() {
      if (!this.newComment.text.trim()) return;
      try {
        const id = this.selectedContract.contract.id;
        await this.api(`/api/contracts/${id}/comments`, { method: 'POST', body: this.newComment });
        this.newComment = { text: '', isExternal: false };
        await this.openContract(id);
        this.detailTab = 'comments';
      } catch (err) {
        this.showToast(err.message, 'error');
      }
    },

    async submitForApproval() {
      try {
        const id = this.selectedContract.contract.id;
        await this.api(`/api/contracts/${id}/submit-approval`, { method: 'POST' });
        await this.openContract(id);
        this.detailTab = 'approvals';
        this.showToast('Submitted for approval.');
      } catch (err) {
        this.showToast(err.message, 'error');
      }
    },

    openDecisionModal(contractId, stepId, title, decision) {
      this.decisionModal = { open: true, contractId, stepId, title, decision, comment: '' };
    },

    async submitDecision() {
      try {
        const m = this.decisionModal;
        await this.api(`/api/contracts/${m.contractId}/approvals/${m.stepId}/decide`, {
          method: 'POST',
          body: { decision: m.decision, comment: m.comment }
        });
        this.decisionModal.open = false;
        this.showToast(`Decision recorded: ${m.decision.replace('_', ' ')}`);
        await this.loadApprovals();
        if (this.page === 'detail' && this.selectedContract?.contract.id === m.contractId) {
          await this.openContract(m.contractId);
          this.detailTab = 'approvals';
        }
      } catch (err) {
        this.showToast(err.message, 'error');
      }
    },

    async sendForSignature() {
      try {
        const id = this.selectedContract.contract.id;
        await this.api(`/api/contracts/${id}/send-for-signature`, { method: 'POST' });
        await this.openContract(id);
        this.showToast('Contract marked Sent for Signature.');
      } catch (err) {
        this.showToast(err.message, 'error');
      }
    },

    openExecuteModal() {
      const today = new Date().toISOString().slice(0, 10);
      const c = this.selectedContract.contract;
      this.executeModal = {
        open: true,
        executionDate: today,
        effectiveDate: c.startDate || today,
        internalSignatory: '',
        counterpartySignatory: '',
        signingMode: 'eSign',
        stampApplicable: c.stampApplicable || 'Applicable',
        stampState: 'Maharashtra',
        stampAmount: '',
        stampCertificateNumber: '',
        stampExemptionReason: '',
        file: null
      };
    },

    async submitExecute() {
      try {
        const id = this.selectedContract.contract.id;
        const m = this.executeModal;
        const fd = new FormData();
        if (m.file) fd.append('signedFile', m.file);
        fd.append('executionDate', m.executionDate);
        fd.append('effectiveDate', m.effectiveDate);
        fd.append('internalSignatory', m.internalSignatory);
        fd.append('counterpartySignatory', m.counterpartySignatory);
        fd.append('signingMode', m.signingMode);
        fd.append('stampApplicable', m.stampApplicable);
        fd.append('stampState', m.stampState);
        fd.append('stampAmount', m.stampAmount);
        fd.append('stampCertificateNumber', m.stampCertificateNumber);
        fd.append('stampExemptionReason', m.stampExemptionReason);

        await this.api(`/api/contracts/${id}/execute`, { method: 'POST', body: fd });
        this.executeModal.open = false;
        await this.openContract(id);
        this.showToast('Contract marked Executed (Active).');
      } catch (err) {
        this.showToast(err.message, 'error');
      }
    },

    async submitRenew() {
      try {
        const id = this.selectedContract.contract.id;
        const res = await this.api(`/api/contracts/${id}/renew`, {
          method: 'POST',
          body: {
            newStartDate: this.renewModal.newStartDate,
            newEndDate: this.renewModal.newEndDate,
            newValue: this.renewModal.newValue || undefined,
            notes: this.renewModal.notes
          }
        });
        this.renewModal.open = false;
        this.showToast(`Created linked renewal ${res.renewedContract.referenceId}`);
        await this.openContract(res.renewedContract.id);
      } catch (err) {
        this.showToast(err.message, 'error');
      }
    },

    async submitTerminate() {
      try {
        const id = this.selectedContract.contract.id;
        await this.api(`/api/contracts/${id}/terminate`, {
          method: 'POST',
          body: this.terminateModal
        });
        this.terminateModal.open = false;
        await this.openContract(id);
        this.showToast('Contract terminated.');
      } catch (err) {
        this.showToast(err.message, 'error');
      }
    },

    async submitArchive() {
      try {
        const id = this.selectedContract.contract.id;
        await this.api(`/api/contracts/${id}/archive`, {
          method: 'POST',
          body: { reason: this.archiveModal.reason }
        });
        this.archiveModal.open = false;
        await this.openContract(id);
        this.showToast('Contract archived.');
      } catch (err) {
        this.showToast(err.message, 'error');
      }
    },

    async toggleLegalHold() {
      try {
        const c = this.selectedContract.contract;
        await this.api(`/api/contracts/${c.id}/legal-hold`, {
          method: 'POST',
          body: { legalHold: !c.legalHold }
        });
        await this.openContract(c.id);
        this.showToast(!c.legalHold ? 'Legal Hold applied.' : 'Legal Hold released.');
      } catch (err) {
        this.showToast(err.message, 'error');
      }
    },

    async addObligation() {
      try {
        const id = this.selectedContract.contract.id;
        await this.api(`/api/contracts/${id}/obligations`, { method: 'POST', body: this.newObligation });
        this.newObligation = { description: '', dueDate: '', recurrence: 'One-time' };
        await this.openContract(id);
        this.detailTab = 'obligations';
      } catch (err) {
        this.showToast(err.message, 'error');
      }
    },

    async completeObligation(oblId) {
      const id = this.selectedContract.contract.id;
      await this.api(`/api/contracts/${id}/obligations/${oblId}`, {
        method: 'PATCH',
        body: { status: 'Completed' }
      });
      await this.openContract(id);
      this.detailTab = 'obligations';
    },

    async runLifecycleSweep() {
      try {
        const res = await this.api('/api/lifecycle/sweep', { method: 'POST' });
        await this.loadDashboard();
        this.showToast(
          `Lifecycle sweep done: ${res.summary.checked} checked, ${res.summary.alertsSent} alerts sent.`
        );
      } catch (err) {
        this.showToast(err.message, 'error');
      }
    },

    async markAllNotificationsRead() {
      const res = await this.api('/api/notifications/read', { method: 'POST', body: {} });
      this.notifications = res.notifications || [];
      this.unreadCount = 0;
    },

    async runLegacyImport(dryRun) {
      if (!this.importForm.csvFile) return this.showToast('Select a CSV file first.', 'error');
      try {
        const fd = new FormData();
        fd.append('csvFile', this.importForm.csvFile);
        if (this.importForm.bundleZip) fd.append('bundleZip', this.importForm.bundleZip);
        const res = await this.api(`/api/imports/legacy?dryRun=${dryRun}`, { method: 'POST', body: fd });
        this.importReport = res.report;
        this.showToast(
          dryRun
            ? `Dry-run complete: ${res.report.validCount} valid, ${res.report.failedCount} failed.`
            : `Imported ${res.report.importedCount} legacy contracts.`
        );
        if (!dryRun) await this.loadContracts();
      } catch (err) {
        this.showToast(err.message, 'error');
      }
    },

    async createCounterparty() {
      try {
        await this.api('/api/counterparties', { method: 'POST', body: this.newCounterpartyForm });
        this.newCounterpartyForm = { name: '', type: 'Vendor', gstin: '', pan: '', msmeFlag: false, udyamNumber: '', state: 'Maharashtra', contactName: '', contactEmail: '' };
        const cpRes = await this.api('/api/counterparties');
        this.counterparties = cpRes.counterparties;
        this.showToast('Counterparty added.');
      } catch (err) {
        this.showToast(err.message, 'error');
      }
    },

    async createTemplate() {
      try {
        await this.api('/api/templates', { method: 'POST', body: this.newTemplateForm });
        this.newTemplateForm = { name: '', category: 'MSA', version: '1.0', body: '' };
        this.templates = (await this.api('/api/templates')).templates;
        this.showToast('Template created.');
      } catch (err) {
        this.showToast(err.message, 'error');
      }
    },

    async createClause() {
      try {
        await this.api('/api/clauses', { method: 'POST', body: this.newClauseForm });
        this.newClauseForm = { name: '', category: 'Liability', riskTag: 'Medium', approvedText: '', fallbackText: '' };
        this.clauses = (await this.api('/api/clauses')).clauses;
        this.showToast('Clause added.');
      } catch (err) {
        this.showToast(err.message, 'error');
      }
    },

    async createUser() {
      try {
        await this.api('/api/users', { method: 'POST', body: this.newUserForm });
        this.newUserForm = { name: '', email: '', password: '', role: 'Requester', department: 'Sales', entity: 'Apex Technologies Pvt Ltd' };
        this.users = (await this.api('/api/users')).users;
        this.showToast('User created.');
      } catch (err) {
        this.showToast(err.message, 'error');
      }
    },

    openOffboardModal(u) {
      const replacement = this.users.find((x) => x.status === 'Active' && x.id !== u.id);
      this.offboardModal = {
        open: true,
        userId: u.id,
        userName: u.name,
        reassignToUserId: replacement ? replacement.id : ''
      };
    },

    async confirmOffboard() {
      try {
        const res = await this.api(`/api/users/${this.offboardModal.userId}`, {
          method: 'PATCH',
          body: { status: 'Deactivated', reassignToUserId: this.offboardModal.reassignToUserId }
        });
        this.offboardModal.open = false;
        this.users = (await this.api('/api/users')).users;
        this.showToast(
          `Deactivated user. Reassigned ${res.reassignedContracts} contracts and ${res.reassignedApprovals} approval steps.`
        );
      } catch (err) {
        this.showToast(err.message, 'error');
      }
    },

    async saveDelegation() {
      try {
        await this.api('/api/delegations', { method: 'POST', body: this.newDelegationForm });
        this.newDelegationForm = { delegateId: '', startDate: '', endDate: '' };
        this.delegations = (await this.api('/api/delegations')).delegations;
        this.showToast('Out-of-office delegation saved.');
      } catch (err) {
        this.showToast(err.message, 'error');
      }
    },

    async saveSettings() {
      try {
        await this.api('/api/settings', { method: 'PATCH', body: this.settingsForm });
        this.showToast('System settings saved.');
      } catch (err) {
        this.showToast(err.message, 'error');
      }
    },

    async verifyAuditChain() {
      const res = await this.api('/api/audit/verify');
      this.auditVerification = res.verification;
      this.showToast(
        res.verification.valid
          ? `Audit chain verified (${res.verification.totalEntries} entries intact).`
          : 'Audit chain integrity issue detected!',
        res.verification.valid ? 'success' : 'error'
      );
    },

    formatInr(val, currency = 'INR') {
      const num = Number(val || 0);
      try {
        return new Intl.NumberFormat(currency === 'INR' ? 'en-IN' : 'en-US', {
          style: 'currency',
          currency: currency || 'INR',
          maximumFractionDigits: 0
        }).format(num);
      } catch {
        return `${currency} ${num.toLocaleString()}`;
      }
    },

    statusBadgeClass(status) {
      const map = {
        'Draft': 'bg-slate-100 text-slate-700',
        'Request Submitted': 'bg-sky-100 text-sky-800',
        'In Drafting': 'bg-indigo-100 text-indigo-800',
        'In Review and Negotiation': 'bg-amber-100 text-amber-800',
        'In Approval': 'bg-purple-100 text-purple-800',
        'Approved': 'bg-teal-100 text-teal-800',
        'Sent for Signature': 'bg-cyan-100 text-cyan-800',
        'Executed (Active)': 'bg-emerald-100 text-emerald-800',
        'Expiring': 'bg-orange-100 text-orange-800',
        'Renewed': 'bg-blue-100 text-blue-800',
        'Expired': 'bg-rose-100 text-rose-800',
        'Terminated': 'bg-red-100 text-red-800',
        'Rejected': 'bg-red-100 text-red-800',
        'Cancelled': 'bg-slate-200 text-slate-600',
        'Archived': 'bg-zinc-200 text-zinc-700'
      };
      return map[status] || 'bg-slate-100 text-slate-700';
    },

    canUserApproveStep(step) {
      if (!this.user || !step || step.status !== 'pending') return false;
      const c = this.selectedContract?.contract;
      if (c && (c.requesterId === this.user.id || c.ownerId === this.user.id)) return false;
      return step.approverId === this.user.id || this.user.role === 'Admin';
    },

    userName(id) {
      const u = this.users.find((x) => x.id === id);
      return u ? u.name : id;
    }
  }));
});
