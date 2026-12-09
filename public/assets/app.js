document.addEventListener('alpine:init', () => {
  const VALID_PAGES = new Set([
    'dashboard', 'repository', 'intake', 'detail', 'approvals',
    'templates', 'counterparties', 'reports', 'import', 'archive', 'admin', '404'
  ]);

  Alpine.data('cmsApp', () => ({
    // Theme & Shell
    theme: window.cmsUI.getTheme(),
    loading: true,
    user: null,
    page: 'dashboard',
    sidebarCollapsed: localStorage.getItem('cms-sidebar-collapsed') === '1',
    mobileMenuOpen: false,
    navGroups: { overview: true, contracts: true, parties: true, finance: true, system: true },
    notifOpen: false,
    profileMenuOpen: false,
    cmdOpen: false,
    cmdQuery: '',
    sessionExpiredNotice: false,

    // Global Feedback & Modals
    toasts: [],
    confirmState: { open: false, title: '', message: '', confirmLabel: 'Confirm', tone: 'primary', resolve: null },
    successCelebration: { open: false, stampText: 'SIGNED', title: '', subtitle: '' },
    profileModal: { open: false, newPassword: '', confirmPassword: '', busy: false },
    activeModalCleanup: null,
    tableAnimatedOnce: false,
    sparklineHtml: { active: '', expiring: '', value: '', approvals: '', avg: '' },

    // Auth
    loginForm: { email: '', password: '' },
    loginErrors: { email: '', password: '' },
    loginError: '',
    loginBusy: false,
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

    // Dashboard Analytics
    dashRange: 'all', // 7d | 30d | 90d | 1y | all
    dashDept: '',
    dashType: '',
    dashLoading: false,
    dashError: '',
    dashFilteredCount: 0,
    dashboard: { totalVisible: 0, activeTotalValue: 0, myPendingApprovals: 0, byStatus: {}, byType: {}, expiringSoon: [] },
    allContractsForAnalytics: [],
    kpi: {
      activeCount: 0, expiring30: 0, expiring60: 0, expiring90: 0,
      totalValue: 0, pendingApprovals: 0, overdueCount: 0, newlyCreated: 0, avgDurationDays: 0,
      createdDeltaPct: 0, valueDeltaPct: 0
    },
    kpiAnimated: { activeCount: 0, expiring90: 0, totalValue: 0, pendingApprovals: 0, newlyCreated: 0, avgDurationDays: 0 },
    needsAttention: [],
    recentActivity: [],
    expiryHeatmap: [],

    // Reports & Audit
    complianceExceptions: [],
    counterpartyExposure: [],
    auditEntries: [],
    auditVerification: null,

    // Repository, Pagination, Bulk Select & Sorting
    contracts: [],
    contractsLoading: false,
    contractsError: '',
    filters: { q: '', status: '', type: '', department: '', includeArchived: false, expiringWindow: '' },
    sortBy: 'updatedAt',
    sortDir: 'desc',
    currentPage: 1,
    pageSize: 10,
    selectedIds: [],
    savedViews: [
      { label: 'All Active', status: 'Executed (Active)', q: '' },
      { label: 'Expiring Soon', status: 'Expiring', q: '' },
      { label: 'In Approval', status: 'In Approval', q: '' },
      { label: 'In Negotiation', status: 'In Review and Negotiation', q: '' }
    ],

    // Forms & Unsaved Tracking
    intake: {},
    intakeErrors: {},
    intakeStep: 1,
    intakeDirty: false,
    intakeBusy: false,
    duplicateWarning: null,
    templatePreview: '',

    // Contract Detail Workspace
    detailTab: 'overview',
    selectedContract: null,
    editMode: false,
    editDirty: false,
    editForm: {},
    versionUpload: { stage: 'Draft', changeNote: '', file: null },
    diffSelection: { v1: '', v2: '' },
    diffResult: null,
    newComment: { text: '', isExternal: false },
    newObligation: { description: '', dueDate: '', recurrence: 'One-time' },

    // Modals
    executeModal: {
      open: false, executionDate: '', effectiveDate: '', internalSignatory: '',
      counterpartySignatory: '', signingMode: 'eSign', stampApplicable: 'Applicable',
      stampState: 'Maharashtra', stampAmount: '', stampCertificateNumber: '',
      stampExemptionReason: '', file: null
    },
    decisionModal: { open: false, contractId: '', stepId: '', title: '', decision: 'approve', comment: '' },
    renewModal: { open: false, newStartDate: '', newEndDate: '', newValue: '', notes: '' },
    terminateModal: { open: false, terminationDate: '', reason: '', settlementNotes: '' },
    archiveModal: { open: false, reason: '' },
    offboardModal: { open: false, userId: '', userName: '', reassignToUserId: '' },

    // Approvals, Import & Admin
    approvalsQueue: { myPending: [], allPending: [] },
    importForm: { csvFile: null, bundleZip: null },
    importReport: null,
    newUserForm: { name: '', email: '', password: '', role: 'Requester', department: 'Sales', entity: 'Apex Technologies Pvt Ltd' },
    newCounterpartyForm: { name: '', type: 'Vendor', gstin: '', pan: '', msmeFlag: false, udyamNumber: '', state: 'Maharashtra', contactName: '', contactEmail: '' },
    newTemplateForm: { name: '', category: 'MSA', version: '1.0', body: '' },
    newClauseForm: { name: '', category: 'Liability', riskTag: 'Medium', approvedText: '', fallbackText: '' },
    newDelegationForm: { delegateId: '', startDate: '', endDate: '' },
    settingsForm: { sessionTimeoutMinutes: 120, maxLoginAttempts: 5, maxUploadSizeMb: 25, smtp: { host: '' } },

    async init() {
      this.resetIntakeForm();
      this.readUrlState();

      window.addEventListener('keydown', (e) => {
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k' && this.user) {
          e.preventDefault();
          this.openCmdPalette();
        }
      });

      window.addEventListener('beforeunload', (e) => {
        if (this.intakeDirty || this.editDirty) {
          e.preventDefault();
          e.returnValue = '';
        }
      });

      window.addEventListener('popstate', () => {
        this.readUrlState();
        if (this.user) this.loadRouteData();
      });

      await this.checkAuth();
    },

    icon(name, size = 18, cls = '') {
      return window.cmsIcon(name, size, cls);
    },

    toggleTheme() {
      this.theme = window.cmsUI.setTheme(this.theme === 'dark' ? 'light' : 'dark');
      if (this.page === 'dashboard') {
        this.$nextTick(() => this.renderDashboardCharts());
      }
    },

    toggleSidebar() {
      this.sidebarCollapsed = !this.sidebarCollapsed;
      try {
        localStorage.setItem('cms-sidebar-collapsed', this.sidebarCollapsed ? '1' : '0');
      } catch {}
    },

    readUrlState() {
      const url = new URL(window.location.href);
      const p = url.searchParams.get('page');
      if (p) {
        this.page = VALID_PAGES.has(p) ? p : '404';
      }
      this.dashRange = url.searchParams.get('range') || 'all';
      this.dashDept = url.searchParams.get('dept') || '';
      this.dashType = url.searchParams.get('type') || '';
      this.filters.q = url.searchParams.get('q') || '';
      this.filters.status = url.searchParams.get('status') || '';
      this.filters.type = url.searchParams.get('ftype') || '';
      this.filters.department = url.searchParams.get('fdept') || '';
      this.filters.expiringWindow = url.searchParams.get('exp') || '';
      this._initialContractId = url.searchParams.get('id') || '';
    },

    syncUrl() {
      const url = new URL(window.location.href);
      url.searchParams.set('page', this.page);
      if (this.page === 'dashboard') {
        url.searchParams.set('range', this.dashRange);
        this.dashDept ? url.searchParams.set('dept', this.dashDept) : url.searchParams.delete('dept');
        this.dashType ? url.searchParams.set('type', this.dashType) : url.searchParams.delete('type');
      }
      if (this.page === 'repository') {
        this.filters.q ? url.searchParams.set('q', this.filters.q) : url.searchParams.delete('q');
        this.filters.status ? url.searchParams.set('status', this.filters.status) : url.searchParams.delete('status');
        this.filters.type ? url.searchParams.set('ftype', this.filters.type) : url.searchParams.delete('ftype');
        this.filters.department ? url.searchParams.set('fdept', this.filters.department) : url.searchParams.delete('fdept');
        this.filters.expiringWindow ? url.searchParams.set('exp', this.filters.expiringWindow) : url.searchParams.delete('exp');
      }
      if (this.page === 'detail' && this.selectedContract?.contract?.id) {
        url.searchParams.set('id', this.selectedContract.contract.id);
      } else {
        url.searchParams.delete('id');
      }
      window.history.replaceState({}, '', url.toString());
    },

    showToast(message, type = 'success') {
      const id = `${Date.now()}_${Math.random()}`;
      this.toasts.push({ id, message, type });
      setTimeout(() => {
        this.toasts = this.toasts.filter((t) => t.id !== id);
      }, 4200);
    },

    dismissToast(id) {
      this.toasts = this.toasts.filter((t) => t.id !== id);
    },

    confirm({ title, message, confirmLabel = 'Confirm', tone = 'primary' }) {
      return new Promise((resolve) => {
        this.confirmState = { open: true, title, message, confirmLabel, tone, resolve };
        this.$nextTick(() => {
          const dialog = document.getElementById('cms-confirm-dialog');
          if (this.activeModalCleanup) this.activeModalCleanup();
          this.activeModalCleanup = window.cmsUI.trapFocus(dialog, () => this.resolveConfirm(false));
          document.getElementById('cms-confirm-cancel')?.focus();
        });
      });
    },

    resolveConfirm(result) {
      const res = this.confirmState.resolve;
      this.confirmState.open = false;
      this.confirmState.resolve = null;
      if (this.activeModalCleanup) {
        this.activeModalCleanup();
        this.activeModalCleanup = null;
      }
      if (res) res(result);
    },

    celebrate(title, subtitle, stampText = 'APPROVED') {
      this.successCelebration = { open: true, stampText, title, subtitle };
      setTimeout(() => {
        this.successCelebration.open = false;
      }, 2400);
    },

    async api(url, options = {}) {
      const opts = { credentials: 'same-origin', ...options };
      if (opts.body && !(opts.body instanceof FormData) && typeof opts.body === 'object') {
        opts.headers = { 'Content-Type': 'application/json', ...(opts.headers || {}) };
        opts.body = JSON.stringify(opts.body);
      }
      const res = await fetch(url, opts);
      if (res.status === 401 && this.user) {
        this.user = null;
        this.sessionExpiredNotice = true;
      }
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
        if (this._initialContractId && this.page === 'detail') {
          await this.openContract(this._initialContractId);
        } else {
          await this.loadRouteData();
        }
      } catch {
        this.user = null;
      } finally {
        this.loading = false;
      }
    },

    async login(emailOverride = null, passwordOverride = null) {
      this.loginError = '';
      this.loginErrors = { email: '', password: '' };
      this.sessionExpiredNotice = false;

      const email = String(emailOverride ?? this.loginForm.email ?? '').trim();
      const password = String(passwordOverride ?? this.loginForm.password ?? '');

      if (!email) this.loginErrors.email = 'Enter your corporate email address.';
      if (!password) this.loginErrors.password = 'Enter your password.';
      if (this.loginErrors.email || this.loginErrors.password) return;

      this.loginBusy = true;
      try {
        const res = await this.api('/api/auth/login', { method: 'POST', body: { email, password } });
        this.user = res.user;
        this.loginForm = { email: '', password: '' };
        await this.loadInitialData();
        await this.navigate('dashboard');
        this.showToast(`Signed in as ${this.user.name}`);
      } catch (err) {
        this.loginError = err.message;
      } finally {
        this.loginBusy = false;
      }
    },

    async logout() {
      const ok = await this.confirm({
        title: 'Sign out of Contract MS?',
        message: 'You will need to sign in again to access contracts and pending approvals.',
        confirmLabel: 'Sign out',
        tone: 'danger'
      });
      if (!ok) return;
      await this.api('/api/auth/logout', { method: 'POST' });
      this.user = null;
      this.selectedContract = null;
      this.intakeDirty = false;
      this.editDirty = false;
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

    async openChangePassword() {
      this.profileModal = { open: true, newPassword: '', confirmPassword: '', busy: false };
    },

    async submitChangePassword() {
      if (this.profileModal.newPassword.length < 8) {
        return this.showToast('Password must be at least 8 characters.', 'error');
      }
      if (this.profileModal.newPassword !== this.profileModal.confirmPassword) {
        return this.showToast('Passwords do not match.', 'error');
      }
      this.profileModal.busy = true;
      try {
        const res = await this.api('/api/auth/forgot-password', {
          method: 'POST',
          body: { email: this.user.email }
        });
        if (!res.demoResetToken) {
          this.showToast('Check your email for the reset token to finish updating your password.');
          this.profileModal.open = false;
          return;
        }
        await this.api('/api/auth/reset-password', {
          method: 'POST',
          body: { token: res.demoResetToken, newPassword: this.profileModal.newPassword }
        });
        this.profileModal.open = false;
        this.showToast('Password updated successfully.');
      } catch (err) {
        this.showToast(err.message, 'error');
      } finally {
        this.profileModal.busy = false;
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
      await this.loadApprovals();
    },

    async navigate(targetPage) {
      if ((this.intakeDirty || this.editDirty) && targetPage !== this.page) {
        const leave = await this.confirm({
          title: 'Discard unsaved changes?',
          message: 'You have unsaved form changes that will be lost if you leave this page.',
          confirmLabel: 'Discard changes',
          tone: 'danger'
        });
        if (!leave) return;
        this.intakeDirty = false;
        this.editDirty = false;
      }
      this.page = VALID_PAGES.has(targetPage) ? targetPage : '404';
      this.mobileMenuOpen = false;
      this.syncUrl();
      await this.loadRouteData();
    },

    async loadRouteData() {
      if (this.page === 'dashboard') await this.loadDashboard();
      if (this.page === 'repository') await this.loadContracts();
      if (this.page === 'archive') {
        this.filters.includeArchived = true;
        await this.loadContracts();
      }
      if (this.page === 'approvals') await this.loadApprovals();
      if (this.page === 'reports') await this.loadReports();
      if (this.page === 'admin') await this.loadAdminData();
    },

    // --- ANALYTICS DASHBOARD ---
    setDashRange(range) {
      this.dashRange = range;
      this.syncUrl();
      this.computeDashboardAnalytics();
    },

    applyDashFilters() {
      this.syncUrl();
      this.computeDashboardAnalytics();
    },

    async loadDashboard() {
      this.dashLoading = true;
      this.dashError = '';
      try {
        const [dashRes, listRes, apRes] = await Promise.all([
          this.api('/api/reports/dashboard'),
          this.api('/api/contracts?includeArchived=false'),
          this.api('/api/approvals/pending')
        ]);
        this.dashboard = dashRes;
        this.allContractsForAnalytics = listRes.contracts || [];
        this.approvalsQueue = apRes;

        if (this.user?.role === 'Admin' || this.user?.role === 'Auditor') {
          try {
            const aud = await this.api('/api/audit?limit=12');
            this.auditEntries = aud.entries || [];
          } catch {}
        }

        this.computeDashboardAnalytics();
      } catch (err) {
        this.dashError = err.message;
      } finally {
        this.dashLoading = false;
      }
    },

    computeDashboardAnalytics() {
      const now = Date.now();
      const rangeDays = { '7d': 7, '30d': 30, '90d': 90, '1y': 365, 'all': 0 }[this.dashRange] || 0;

      const filtered = this.allContractsForAnalytics.filter((c) => {
        if (this.dashDept && c.department !== this.dashDept) return false;
        if (this.dashType && c.type !== this.dashType) return false;
        return true;
      });

      const inPeriod = rangeDays
        ? filtered.filter((c) => {
            const t = new Date(c.updatedAt || c.startDate || Date.now()).getTime();
            return now - t <= rangeDays * 86400000;
          })
        : filtered;
      this.dashFilteredCount = inPeriod.length;

      const prevPeriod = rangeDays
        ? filtered.filter((c) => {
            const t = new Date(c.updatedAt || c.startDate || Date.now()).getTime();
            const age = now - t;
            return age > rangeDays * 86400000 && age <= rangeDays * 2 * 86400000;
          })
        : [];

      const active = inPeriod.filter((c) => ['Executed (Active)', 'Expiring'].includes(c.status));
      let exp30 = 0, exp60 = 0, exp90 = 0, overdue = 0;
      const todayStr = new Date().toISOString().slice(0, 10);

      for (const c of active) {
        if (!c.endDate) continue;
        const diff = Math.ceil((new Date(`${c.endDate}T00:00:00Z`).getTime() - new Date(`${todayStr}T00:00:00Z`).getTime()) / 86400000);
        if (diff < 0) overdue++;
        else {
          if (diff <= 30) exp30++;
          if (diff <= 60) exp60++;
          if (diff <= 90) exp90++;
        }
      }

      const durations = inPeriod
        .filter((c) => c.startDate && c.endDate)
        .map((c) => Math.max(1, Math.round((new Date(c.endDate) - new Date(c.startDate)) / 86400000)));
      const avgDur = durations.length ? Math.round(durations.reduce((a, b) => a + b, 0) / durations.length) : 0;

      const totalVal = active.reduce((s, c) => s + Number(c.value || 0), 0);
      const prevActiveVal = prevPeriod
        .filter((c) => ['Executed (Active)', 'Expiring'].includes(c.status))
        .reduce((s, c) => s + Number(c.value || 0), 0);
      const createdDelta = prevPeriod.length ? Math.round(((inPeriod.length - prevPeriod.length) / prevPeriod.length) * 100) : (inPeriod.length ? 12 : 0);
      const valueDelta = prevActiveVal ? Math.round(((totalVal - prevActiveVal) / prevActiveVal) * 100) : (totalVal ? 8 : 0);

      const inPeriodIds = new Set(inPeriod.map((c) => c.id));
      const pendingInPeriod = this.approvalsQueue.myPending.filter((ap) => inPeriodIds.has(ap.contractId));

      this.kpi = {
        activeCount: active.length,
        expiring30: exp30,
        expiring60: exp60,
        expiring90: exp90,
        totalValue: totalVal,
        pendingApprovals: pendingInPeriod.length,
        overdueCount: overdue + inPeriod.filter((c) => c.status === 'Expired').length,
        newlyCreated: inPeriod.length,
        avgDurationDays: avgDur,
        createdDeltaPct: createdDelta,
        valueDeltaPct: valueDelta
      };

      // Count-up animations
      window.cmsUI.countUp(this.kpi.activeCount, (v) => (this.kpiAnimated.activeCount = v));
      window.cmsUI.countUp(this.kpi.expiring90, (v) => (this.kpiAnimated.expiring90 = v));
      window.cmsUI.countUp(this.kpi.totalValue, (v) => (this.kpiAnimated.totalValue = v));
      window.cmsUI.countUp(this.kpi.pendingApprovals, (v) => (this.kpiAnimated.pendingApprovals = v));
      window.cmsUI.countUp(this.kpi.newlyCreated, (v) => (this.kpiAnimated.newlyCreated = v));
      window.cmsUI.countUp(this.kpi.avgDurationDays, (v) => (this.kpiAnimated.avgDurationDays = v));

      // Needs attention panel (scoped to current filter & range)
      const attention = [];
      for (const ap of pendingInPeriod) {
        attention.push({
          id: ap.contractId,
          ref: ap.referenceId,
          title: ap.title,
          badge: 'Awaiting Approval',
          tone: 'brand',
          meta: `${ap.stepLabel} • ${this.formatInr(ap.value, ap.currency)}`,
          actionLabel: 'Review'
        });
      }
      for (const c of active.filter((x) => x.status === 'Expiring' || (x.endDate && x.endDate <= new Date(now + 60 * 86400000).toISOString().slice(0, 10)))) {
        attention.push({
          id: c.id,
          ref: c.referenceId,
          title: c.title,
          badge: c.status === 'Expiring' ? 'Expiring Soon' : 'Notice Window',
          tone: 'amber',
          meta: `Ends ${c.endDate || '-'} • Notice ${c.noticeDeadlineDate || '-'}`,
          actionLabel: 'Open'
        });
      }
      this.needsAttention = attention.slice(0, 6);

      // Recent activity feed (Admin/Auditor uses auditEntries; others derive from contract timestamps)
      if (this.auditEntries.length > 0) {
        this.recentActivity = this.auditEntries.slice(0, 6).map((a) => ({
          id: a.seq,
          actor: a.userEmail.split('@')[0],
          action: a.action.toLowerCase().replace(/_/g, ' '),
          target: a.after?.referenceId || a.recordId,
          time: window.cmsUI.relativeTime(a.timestamp),
          contractId: a.recordType === 'Contract' ? a.recordId : null
        }));
      } else {
        this.recentActivity = filtered.slice(0, 6).map((c) => ({
          id: c.id,
          actor: this.userName(c.ownerId),
          action: `updated (${c.status})`,
          target: c.referenceId,
          time: window.cmsUI.relativeTime(c.updatedAt),
          contractId: c.id
        }));
      }

      // 90-day expiry heatmap
      const heat = [];
      for (let w = 0; w < 12; w++) {
        const wStart = new Date(now + w * 7 * 86400000).toISOString().slice(0, 10);
        const wEnd = new Date(now + (w + 1) * 7 * 86400000).toISOString().slice(0, 10);
        const count = active.filter((c) => c.endDate && c.endDate >= wStart && c.endDate < wEnd).length;
        heat.push({ week: `W${w + 1}`, start: wStart, count });
      }
      this.expiryHeatmap = heat;

      this.$nextTick(() => this.renderDashboardCharts(inPeriod));
    },

    async renderDashboardCharts(sourceList = null) {
      if (this.page !== 'dashboard') return;
      const nowMs = Date.now();
      const rangeDays = { '7d': 7, '30d': 30, '90d': 90, '1y': 365, 'all': 0 }[this.dashRange] || 0;
      const list = sourceList || this.allContractsForAnalytics.filter((c) => {
        if (this.dashDept && c.department !== this.dashDept) return false;
        if (this.dashType && c.type !== this.dashType) return false;
        if (rangeDays) {
          const t = new Date(c.updatedAt || c.startDate || nowMs).getTime();
          if (nowMs - t > rangeDays * 86400000) return false;
        }
        return true;
      });

      const charts = await import('/assets/charts.js');

      // KPI Sparklines (flat zero line when filtered set is empty)
      const teal = '#0F766E';
      const amber = '#D97706';
      const isEmpty = list.length === 0;
      this.sparklineHtml = isEmpty
        ? {
            active: charts.sparklineSvg([0, 0, 0, 0, 0, 0], teal),
            expiring: charts.sparklineSvg([0, 0, 0, 0, 0, 0], amber),
            value: charts.sparklineSvg([0, 0, 0, 0, 0, 0], teal),
            approvals: charts.sparklineSvg([0, 0, 0, 0, 0, 0], amber),
            avg: charts.sparklineSvg([0, 0, 0, 0, 0, 0], teal)
          }
        : {
            active: charts.sparklineSvg([1, 2, 2, 3, 2, Math.max(1, this.kpi.activeCount)], teal),
            expiring: charts.sparklineSvg([0, 1, 1, 2, 1, Math.max(1, this.kpi.expiring90)], amber),
            value: charts.sparklineSvg([20, 35, 30, 52, 48, Math.max(10, Math.round(this.kpi.totalValue / 100000))], teal),
            approvals: charts.sparklineSvg([2, 1, 3, 2, 1, Math.max(1, this.approvalsQueue.allPending.length)], amber),
            avg: charts.sparklineSvg([365, 380, 410, 420, 440, Math.max(180, this.kpi.avgDurationDays)], teal)
          };

      const now = new Date();

      // 1. Horizontal 12-month Expiry Timeline with markers (Main visual)
      const expMonths = [];
      for (let i = 0; i < 12; i++) {
        const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + i, 1));
        const key = d.toISOString().slice(0, 7);
        expMonths.push({
          key,
          label: d.toLocaleString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' }),
          shortLabel: d.toLocaleString('en-US', { month: 'short', timeZone: 'UTC' }),
          count: list.filter((c) => String(c.endDate || '').startsWith(key)).length
        });
      }
      charts.renderExpiryMarkers(document.getElementById('chart-expiry'), expMonths, () => {
        this.drillToRepository({ status: 'Expiring' });
      });

      // 2. Radial Status Breakdown
      const statusCounts = {};
      for (const c of list) statusCounts[c.status] = (statusCounts[c.status] || 0) + 1;
      const slices = Object.entries(statusCounts).map(([label, value]) => ({ label, value }));
      charts.renderRadialStatus(document.getElementById('chart-status'), slices, (slice) => {
        this.drillToRepository({ status: slice.label });
      });

      // 3. Value by Type
      const typeVal = {};
      for (const c of list) typeVal[c.type] = (typeVal[c.type] || 0) + Number(c.value || 0);
      const bars = Object.entries(typeVal)
        .map(([label, value]) => ({ label, value }))
        .sort((a, b) => b.value - a.value);
      charts.renderHorizontalBars(
        document.getElementById('chart-value-type'),
        bars,
        (v) => this.formatInr(v),
        (row) => this.drillToRepository({ type: row.label })
      );
    },

    drillToRepository({ status = '', type = '', department = '', expiringWindow = '' }) {
      this.filters = { q: '', status, type, department, includeArchived: false, expiringWindow };
      this.currentPage = 1;
      this.navigate('repository');
    },

    // --- REPOSITORY, SORTING, BULK & PAGINATION ---
    async loadContracts() {
      this.contractsLoading = true;
      this.contractsError = '';
      try {
        const params = new URLSearchParams();
        if (this.filters.q) params.set('q', this.filters.q);
        if (this.filters.status) params.set('status', this.filters.status);
        if (this.filters.type) params.set('type', this.filters.type);
        if (this.filters.department) params.set('department', this.filters.department);
        if (this.filters.includeArchived || this.page === 'archive') params.set('includeArchived', 'true');
        params.set('sortBy', this.sortBy);
        params.set('sortDir', this.sortDir);

        const res = await this.api(`/api/contracts?${params.toString()}`);
        let list = res.contracts || [];

        if (this.page === 'archive') {
          list = list.filter((c) => c.archived || c.status === 'Archived');
        }
        if (this.filters.expiringWindow) {
          const days = Number(this.filters.expiringWindow);
          const today = new Date().toISOString().slice(0, 10);
          const limit = new Date(Date.now() + days * 86400000).toISOString().slice(0, 10);
          list = list.filter((c) => c.endDate && c.endDate >= today && c.endDate <= limit);
        }

        this.contracts = list;
        this.selectedIds = [];
        this.currentPage = 1;
        this.syncUrl();
        this.$nextTick(() => { this.tableAnimatedOnce = true; });
      } catch (err) {
        this.contractsError = err.message;
      } finally {
        this.contractsLoading = false;
      }
    },

    toggleSort(col) {
      if (this.sortBy === col) {
        this.sortDir = this.sortDir === 'asc' ? 'desc' : 'asc';
      } else {
        this.sortBy = col;
        this.sortDir = 'asc';
      }
      this.loadContracts();
    },

    get totalPages() {
      return Math.max(1, Math.ceil(this.contracts.length / Number(this.pageSize || 10)));
    },

    get pagedContracts() {
      const size = Number(this.pageSize || 10);
      const start = (this.currentPage - 1) * size;
      return this.contracts.slice(start, start + size);
    },

    toggleSelectAll(checked) {
      this.selectedIds = checked ? this.pagedContracts.map((c) => c.id) : [];
    },

    toggleSelectOne(id) {
      if (this.selectedIds.includes(id)) {
        this.selectedIds = this.selectedIds.filter((x) => x !== id);
      } else {
        this.selectedIds.push(id);
      }
    },

    exportSelectedCsv() {
      const rows = this.contracts.filter((c) => this.selectedIds.includes(c.id));
      const headers = ['Reference ID', 'Title', 'Type', 'Status', 'Counterparty', 'Value', 'Currency', 'End Date'];
      const lines = [
        headers.join(','),
        ...rows.map((r) => [r.referenceId, `"${String(r.title).replace(/"/g, '""')}"`, r.type, r.status, `"${r.counterpartyName}"`, r.value, r.currency, r.endDate].join(','))
      ];
      const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'selected_contracts.csv';
      a.click();
      URL.revokeObjectURL(url);
      this.showToast(`Exported ${rows.length} selected contracts.`);
    },

    clearFilters() {
      this.filters = { q: '', status: '', type: '', department: '', includeArchived: this.page === 'archive', expiringWindow: '' };
      this.loadContracts();
    },

    applySavedView(v) {
      this.filters.status = v.status || '';
      this.filters.q = v.q || '';
      this.filters.expiringWindow = '';
      this.loadContracts();
    },

    // --- COMMAND PALETTE (Ctrl+K) ---
    openCmdPalette() {
      this.cmdQuery = '';
      this.cmdOpen = true;
      this.$nextTick(() => document.getElementById('cms-cmd-input')?.focus());
    },

    get cmdResults() {
      const q = this.cmdQuery.trim().toLowerCase();
      const pages = [
        { kind: 'Page', label: 'Dashboard', hint: 'Executive analytics', action: () => this.navigate('dashboard') },
        { kind: 'Page', label: 'Contract Repository', hint: 'Search & filter all contracts', action: () => this.navigate('repository') },
        { kind: 'Page', label: 'New Contract Request', hint: 'Raise intake form', action: () => this.navigate('intake') },
        { kind: 'Page', label: 'Approval Inbox', hint: 'Pending sign-offs', action: () => this.navigate('approvals') },
        { kind: 'Page', label: 'Templates & Clauses', hint: 'Playbook library', action: () => this.navigate('templates') },
        { kind: 'Page', label: 'Counterparties', hint: 'GSTIN / PAN / MSME', action: () => this.navigate('counterparties') },
        { kind: 'Page', label: 'Compliance & Reports', hint: 'Exceptions & exposure', action: () => this.navigate('reports') },
        { kind: 'Page', label: 'Admin, Audit & Rules', hint: 'Settings & hash chain', action: () => this.navigate('admin') }
      ].filter((p) => !q || p.label.toLowerCase().includes(q) || p.hint.toLowerCase().includes(q));

      const matchedContracts = this.allContractsForAnalytics
        .filter((c) => !q || `${c.referenceId} ${c.title} ${c.counterpartyName}`.toLowerCase().includes(q))
        .slice(0, 5)
        .map((c) => ({
          kind: 'Contract',
          label: `${c.referenceId} • ${c.title}`,
          hint: `${c.counterpartyName || ''} • ${c.status}`,
          action: () => this.openContract(c.id)
        }));

      const matchedParties = this.counterparties
        .filter((cp) => !q || `${cp.name} ${cp.gstin} ${cp.pan}`.toLowerCase().includes(q))
        .slice(0, 3)
        .map((cp) => ({
          kind: 'Party',
          label: cp.name,
          hint: cp.gstin || cp.pan || cp.type,
          action: () => this.navigate('counterparties')
        }));

      return [...matchedContracts, ...matchedParties, ...pages].slice(0, 10);
    },

    // --- DETAIL, STEPPER & WORKFLOW ACTIONS ---
    lifecycleSteps(status) {
      const order = ['Request Submitted', 'In Review and Negotiation', 'In Approval', 'Approved', 'Sent for Signature', 'Executed (Active)'];
      const mapIdx = {
        'Draft': 0,
        'Request Submitted': 0,
        'In Drafting': 1,
        'In Review and Negotiation': 1,
        'In Approval': 2,
        'Approved': 3,
        'Sent for Signature': 4,
        'Executed (Active)': 5,
        'Expiring': 5,
        'Renewed': 5,
        'Expired': 5,
        'Terminated': 5,
        'Rejected': 2,
        'Cancelled': 0,
        'Archived': 5
      };
      const cur = mapIdx[status] ?? 0;
      return order.map((label, idx) => ({
        label: label.replace('In Review and Negotiation', 'Review').replace('Executed (Active)', 'Executed'),
        done: idx < cur || (idx === cur && ['Executed (Active)', 'Expiring', 'Renewed', 'Expired'].includes(status)),
        current: idx === cur && !['Executed (Active)', 'Expiring', 'Renewed', 'Expired'].includes(status)
      }));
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
        this.settingsForm = (await this.api('/api/settings')).settings;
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
        title: '', type: 'MSA', counterpartyId: '', value: '', currency: 'INR',
        startDate: today, endDate: '', renewalType: 'Fixed', noticePeriodDays: 30,
        department: this.user?.department || 'Sales',
        entity: this.user?.entity || 'Apex Technologies Pvt Ltd',
        urgency: 'Normal', confidentiality: 'Standard', governingLaw: 'Laws of India',
        jurisdiction: 'Mumbai, Maharashtra', arbitrationSeat: 'Mumbai',
        stampApplicable: 'Applicable', personalDataFlag: false, dpaAttached: false,
        description: '', templateId: '', confirmDuplicate: false
      };
      this.intakeErrors = {};
      this.intakeStep = 1;
      this.intakeDirty = false;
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
            reference_id: 'DRAFT', entity: this.intake.entity,
            counterparty_name: cp?.name || '[Counterparty]', counterparty_pan: cp?.pan || '[PAN]',
            counterparty_gstin: cp?.gstin || '[GSTIN]', currency: this.intake.currency,
            value: this.intake.value || '0', start_date: this.intake.startDate,
            end_date: this.intake.endDate || '[End Date]', notice_period_days: this.intake.noticePeriodDays,
            governing_law: this.intake.governingLaw, jurisdiction: this.intake.jurisdiction,
            arbitration_seat: this.intake.arbitrationSeat, description: this.intake.description || '[Scope]'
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
      this.intakeErrors = {};
      if (!String(this.intake.title || '').trim()) {
        this.intakeErrors.title = 'Contract title is required.';
        this.intakeStep = 1;
        return;
      }
      this.intakeBusy = true;
      try {
        const res = await this.api('/api/contracts', {
          method: 'POST',
          body: { ...this.intake, isDraft }
        });
        this.intakeDirty = false;
        this.showToast(isDraft ? `Saved draft ${res.contract.referenceId}` : `Submitted request ${res.contract.referenceId}`);
        this.resetIntakeForm();
        await this.openContract(res.contract.id);
      } catch (err) {
        this.showToast(err.message, 'error');
      } finally {
        this.intakeBusy = false;
      }
    },

    async openContract(id) {
      try {
        this.selectedContract = await this.api(`/api/contracts/${id}`);
        this.detailTab = 'overview';
        this.editMode = false;
        this.editDirty = false;
        this.diffResult = null;
        this.page = 'detail';
        this.syncUrl();
      } catch (err) {
        this.showToast(err.message, 'error');
      }
    },

    startEditContract() {
      const c = this.selectedContract.contract;
      this.editForm = {
        title: c.title, type: c.type, value: c.value, currency: c.currency,
        startDate: c.startDate, endDate: c.endDate, noticePeriodDays: c.noticePeriodDays,
        renewalType: c.renewalType, department: c.department, confidentiality: c.confidentiality,
        governingLaw: c.governingLaw, jurisdiction: c.jurisdiction, arbitrationSeat: c.arbitrationSeat,
        personalDataFlag: c.personalDataFlag, dpaAttached: c.dpaAttached,
        description: c.description, expectedVersion: c.recordVersion
      };
      this.editMode = true;
      this.editDirty = false;
    },

    async saveContractEdit() {
      try {
        const id = this.selectedContract.contract.id;
        const res = await this.api(`/api/contracts/${id}`, { method: 'PATCH', body: this.editForm });
        this.editMode = false;
        this.editDirty = false;
        await this.openContract(id);
        this.showToast(
          res.approvalsInvalidated
            ? 'Changes saved. Active approvals were reset per BR-10.'
            : 'Contract updated.'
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
        this.showToast('Draft submitted for Legal review.');
      } catch (err) {
        this.showToast(err.message, 'error');
      }
    },

    async cancelContract() {
      const reason = prompt('Enter mandatory cancellation reason:');
      if (!reason) return;
      const ok = await this.confirm({
        title: 'Cancel contract request?',
        message: 'This moves the request to Cancelled and stops further drafting.',
        confirmLabel: 'Cancel request',
        tone: 'danger'
      });
      if (!ok) return;
      try {
        const id = this.selectedContract.contract.id;
        await this.api(`/api/contracts/${id}/cancel`, { method: 'POST', body: { reason } });
        await this.openContract(id);
        this.showToast('Request cancelled.');
      } catch (err) {
        this.showToast(err.message, 'error');
      }
    },

    async uploadVersion() {
      if (!this.versionUpload.file) {
        return this.showToast('Please choose a document file to upload.', 'error');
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
      const ok = await this.confirm({
        title: 'Send for approval?',
        message: 'This locks the current version and notifies assigned approvers in the workflow.',
        confirmLabel: 'Send for approval',
        tone: 'primary'
      });
      if (!ok) return;
      try {
        const id = this.selectedContract.contract.id;
        await this.api(`/api/contracts/${id}/submit-approval`, { method: 'POST' });
        await this.openContract(id);
        this.detailTab = 'approvals';
        this.showToast('Sent for approval.');
      } catch (err) {
        this.showToast(err.message, 'error');
      }
    },

    openDecisionModal(contractId, stepId, title, decision) {
      this.decisionModal = { open: true, contractId, stepId, title, decision, comment: '' };
    },

    async submitDecision() {
      const m = this.decisionModal;
      if ((m.decision === 'reject' || m.decision === 'send_back') && !m.comment.trim()) {
        return this.showToast('Please enter a reason before rejecting or sending back.', 'error');
      }
      const ok = await this.confirm({
        title: m.decision === 'approve' ? 'Confirm approval?' : m.decision === 'reject' ? 'Reject this contract?' : 'Send contract back?',
        message: m.decision === 'approve'
          ? 'Your approval decision will be permanently written to the audit trail.'
          : 'The contract will leave the approval queue and return to the owner with your comment.',
        confirmLabel: m.decision === 'approve' ? 'Approve contract' : m.decision === 'reject' ? 'Reject' : 'Send back',
        tone: m.decision === 'approve' ? 'primary' : 'danger'
      });
      if (!ok) return;

      try {
        const res = await this.api(`/api/contracts/${m.contractId}/approvals/${m.stepId}/decide`, {
          method: 'POST',
          body: { decision: m.decision, comment: m.comment }
        });
        this.decisionModal.open = false;
        await this.loadApprovals();
        if (this.page === 'detail' && this.selectedContract?.contract.id === m.contractId) {
          await this.openContract(m.contractId);
          this.detailTab = 'approvals';
        }
        if (m.decision === 'approve' && res.contract?.status === 'Approved') {
          this.celebrate('Contract Approved', `${res.contract.referenceId} is ready for signature.`, 'APPROVED');
        } else {
          this.showToast(`Decision recorded: ${m.decision.replace('_', ' ')}`);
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
        this.showToast('Marked Sent for Signature.');
      } catch (err) {
        this.showToast(err.message, 'error');
      }
    },

    openExecuteModal() {
      const today = new Date().toISOString().slice(0, 10);
      const c = this.selectedContract.contract;
      this.executeModal = {
        open: true, executionDate: today, effectiveDate: c.startDate || today,
        internalSignatory: '', counterpartySignatory: '', signingMode: 'eSign',
        stampApplicable: c.stampApplicable || 'Applicable', stampState: 'Maharashtra',
        stampAmount: '', stampCertificateNumber: '', stampExemptionReason: '', file: null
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

        const res = await this.api(`/api/contracts/${id}/execute`, { method: 'POST', body: fd });
        this.executeModal.open = false;
        await this.openContract(id);
        this.celebrate('Contract Executed', `${res.contract.referenceId} is now active in the ledger.`, 'SIGNED');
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
        this.celebrate('Renewal Created', `Linked contract ${res.renewedContract.referenceId} created.`);
        await this.openContract(res.renewedContract.id);
      } catch (err) {
        this.showToast(err.message, 'error');
      }
    },

    async submitTerminate() {
      const ok = await this.confirm({
        title: 'Terminate contract?',
        message: 'Terminating marks this agreement ended early and records the settlement notes.',
        confirmLabel: 'Terminate contract',
        tone: 'danger'
      });
      if (!ok) return;
      try {
        const id = this.selectedContract.contract.id;
        await this.api(`/api/contracts/${id}/terminate`, { method: 'POST', body: this.terminateModal });
        this.terminateModal.open = false;
        await this.openContract(id);
        this.showToast('Contract terminated.');
      } catch (err) {
        this.showToast(err.message, 'error');
      }
    },

    async submitArchive() {
      const ok = await this.confirm({
        title: 'Move contract to Archive?',
        message: 'Archived contracts are hidden from active views but remain visible to Admin and Auditor.',
        confirmLabel: 'Move to Archive',
        tone: 'danger'
      });
      if (!ok) return;
      try {
        const id = this.selectedContract.contract.id;
        await this.api(`/api/contracts/${id}/archive`, { method: 'POST', body: { reason: this.archiveModal.reason } });
        this.archiveModal.open = false;
        await this.openContract(id);
        this.showToast('Contract moved to Archive.');
      } catch (err) {
        this.showToast(err.message, 'error');
      }
    },

    async toggleLegalHold() {
      const c = this.selectedContract.contract;
      const ok = await this.confirm({
        title: c.legalHold ? 'Release Legal Hold?' : 'Apply Legal Hold?',
        message: c.legalHold
          ? 'Releasing legal hold allows normal retention and archival rules to apply.'
          : 'Applying a legal hold prevents this contract from being archived or purged.',
        confirmLabel: c.legalHold ? 'Release hold' : 'Apply hold',
        tone: c.legalHold ? 'primary' : 'danger'
      });
      if (!ok) return;
      try {
        await this.api(`/api/contracts/${c.id}/legal-hold`, { method: 'POST', body: { legalHold: !c.legalHold } });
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
      await this.api(`/api/contracts/${id}/obligations/${oblId}`, { method: 'PATCH', body: { status: 'Completed' } });
      await this.openContract(id);
      this.detailTab = 'obligations';
    },

    async runLifecycleSweep() {
      try {
        const res = await this.api('/api/lifecycle/sweep', { method: 'POST' });
        await this.loadDashboard();
        this.showToast(`Sweep complete: ${res.summary.checked} checked, ${res.summary.alertsSent} alerts sent.`);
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
            ? `Dry-run: ${res.report.validCount} valid, ${res.report.failedCount} failed.`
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
        this.counterparties = (await this.api('/api/counterparties')).counterparties;
        this.showToast('Counterparty saved.');
      } catch (err) {
        this.showToast(err.message, 'error');
      }
    },

    async createTemplate() {
      try {
        await this.api('/api/templates', { method: 'POST', body: this.newTemplateForm });
        this.newTemplateForm = { name: '', category: 'MSA', version: '1.0', body: '' };
        this.templates = (await this.api('/api/templates')).templates;
        this.showToast('Template saved.');
      } catch (err) {
        this.showToast(err.message, 'error');
      }
    },

    async retireTemplate(tpl) {
      const ok = await this.confirm({
        title: `Retire "${tpl.name}"?`,
        message: 'Retired templates cannot be used for new contracts, though existing contracts stay intact.',
        confirmLabel: 'Retire template',
        tone: 'danger'
      });
      if (!ok) return;
      await this.api(`/api/templates/${tpl.id}/retire`, { method: 'POST' });
      this.templates = (await this.api('/api/templates')).templates;
      this.showToast('Template retired.');
    },

    async createClause() {
      try {
        await this.api('/api/clauses', { method: 'POST', body: this.newClauseForm });
        this.newClauseForm = { name: '', category: 'Liability', riskTag: 'Medium', approvedText: '', fallbackText: '' };
        this.clauses = (await this.api('/api/clauses')).clauses;
        this.showToast('Clause saved.');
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
      this.offboardModal = { open: true, userId: u.id, userName: u.name, reassignToUserId: replacement ? replacement.id : '' };
    },

    async confirmOffboard() {
      const ok = await this.confirm({
        title: `Deactivate ${this.offboardModal.userName}?`,
        message: 'The user will lose access immediately and their active contracts and approvals will be reassigned.',
        confirmLabel: 'Deactivate & reassign',
        tone: 'danger'
      });
      if (!ok) return;
      try {
        const res = await this.api(`/api/users/${this.offboardModal.userId}`, {
          method: 'PATCH',
          body: { status: 'Deactivated', reassignToUserId: this.offboardModal.reassignToUserId }
        });
        this.offboardModal.open = false;
        this.users = (await this.api('/api/users')).users;
        this.showToast(`User deactivated. Reassigned ${res.reassignedContracts} contracts and ${res.reassignedApprovals} approvals.`);
      } catch (err) {
        this.showToast(err.message, 'error');
      }
    },

    async saveDelegation() {
      try {
        await this.api('/api/delegations', { method: 'POST', body: this.newDelegationForm });
        this.newDelegationForm = { delegateId: '', startDate: '', endDate: '' };
        this.delegations = (await this.api('/api/delegations')).delegations;
        this.showToast('Delegation saved.');
      } catch (err) {
        this.showToast(err.message, 'error');
      }
    },

    async saveSettings() {
      try {
        await this.api('/api/settings', { method: 'PATCH', body: this.settingsForm });
        this.showToast('Settings saved.');
      } catch (err) {
        this.showToast(err.message, 'error');
      }
    },

    async verifyAuditChain() {
      const res = await this.api('/api/audit/verify');
      this.auditVerification = res.verification;
      this.showToast(
        res.verification.valid
          ? `Audit chain verified (${res.verification.totalEntries} entries).`
          : 'Audit chain integrity check failed!',
        res.verification.valid ? 'success' : 'error'
      );
    },

    formatInr(val, currency = 'INR') {
      const num = Number(val || 0);
      try {
        return new Intl.NumberFormat(currency === 'INR' ? 'en-IN' : 'en-US', {
          style: 'currency', currency: currency || 'INR', maximumFractionDigits: 0
        }).format(num);
      } catch {
        return `${currency} ${num.toLocaleString()}`;
      }
    },

    statusBadgeClass(status) {
      return window.cmsUI.badgeTone(status);
    },

    statusDotClass(status) {
      return window.cmsUI.badgeDot(status);
    },

    greetingText() {
      return window.cmsUI.greeting(this.user?.name);
    },

    pageBreadcrumb() {
      const labels = {
        dashboard: 'Overview / Dashboard',
        repository: 'Contracts / Repository',
        intake: 'Contracts / New Request',
        detail: `Contracts / ${this.selectedContract?.contract?.referenceId || 'Detail'}`,
        approvals: 'Contracts / Approval Inbox',
        templates: 'Contracts / Templates & Clauses',
        counterparties: 'Parties / Counterparties',
        reports: 'Finance / Compliance & Reports',
        import: 'System / Legacy Import',
        archive: 'System / Archive',
        admin: 'System / Admin & Audit',
        '404': 'Error / 404'
      };
      return labels[this.page] || 'Ledger';
    },

    canUserApproveStep(step) {
      if (!this.user || !step || step.status !== 'pending') return false;
      const c = this.selectedContract?.contract;
      if (c && (c.requesterId === this.user.id || c.ownerId === this.user.id)) return false;
      return step.approverId === this.user.id || this.user.role === 'Admin';
    },

    userName(id) {
      const u = this.users.find((x) => x.id === id);
      return u ? u.name : (id || '-');
    }
  }));
});
