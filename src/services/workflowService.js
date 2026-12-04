const { generateId } = require('../utils/crypto');

class WorkflowService {
  constructor(storage, notificationService) {
    this.storage = storage;
    this.notifications = notificationService;
  }

  listRules() {
    return this.storage
      .listJsonDirSync('workflows')
      .filter((r) => r.active !== false)
      .sort((a, b) => Number(b.priority || 0) - Number(a.priority || 0));
  }

  listDelegations() {
    return this.storage.listJsonDirSync('delegations').filter((d) => d.active !== false);
  }

  resolveDelegate(userId) {
    const today = new Date().toISOString().slice(0, 10);
    const active = this.listDelegations().find(
      (d) =>
        d.delegatorId === userId &&
        d.active !== false &&
        (!d.startDate || d.startDate <= today) &&
        (!d.endDate || d.endDate >= today)
    );
    return active ? active.delegateId : null;
  }

  matchRuleForContract(contract) {
    const rules = this.listRules();
    const val = Number(contract.value || 0);

    for (const rule of rules) {
      if (rule.contractTypes && rule.contractTypes.length > 0 && !rule.contractTypes.includes(contract.type)) {
        continue;
      }
      if (rule.departments && rule.departments.length > 0 && !rule.departments.includes(contract.department)) {
        continue;
      }
      if (typeof rule.minValue === 'number' && val < rule.minValue) continue;
      if (typeof rule.maxValue === 'number' && rule.maxValue > 0 && val > rule.maxValue) continue;
      return rule;
    }

    // Fallback default rule if none matched
    return (
      rules.find((r) => r.isDefault) || {
        id: 'wf_default',
        name: 'Default Standard Approval',
        steps: [
          { stepOrder: 1, mode: 'sequential', label: 'Legal Review', approverRole: 'Legal', slaHours: 48 },
          { stepOrder: 2, mode: 'sequential', label: 'Approver Sign-off', approverRole: 'Approver', slaHours: 48 }
        ]
      }
    );
  }

  resolveApproverUser(step, contract) {
    const users = this.storage.listJsonDirSync('users').filter((u) => u.status === 'Active');
    let candidate = null;

    if (step.approverUserId) {
      candidate = users.find((u) => u.id === step.approverUserId);
    }
    if (!candidate && step.approverEmail) {
      candidate = users.find((u) => u.email.toLowerCase() === step.approverEmail.toLowerCase());
    }
    if (!candidate && step.approverRole) {
      // Prefer someone in same department or different from requester/owner
      const roleMatches = users.filter((u) => u.role === step.approverRole);
      candidate =
        roleMatches.find(
          (u) =>
            u.id !== contract.requesterId &&
            u.id !== contract.ownerId &&
            (!contract.department || u.department === contract.department)
        ) ||
        roleMatches.find((u) => u.id !== contract.requesterId && u.id !== contract.ownerId) ||
        roleMatches[0];
    }
    if (!candidate) return null;

    const delegateId = this.resolveDelegate(candidate.id);
    if (delegateId) {
      const delegate = users.find((u) => u.id === delegateId);
      if (delegate) {
        return { user: delegate, delegatedFrom: candidate.id };
      }
    }
    return { user: candidate, delegatedFrom: null };
  }

  async startApproval(contract, actor) {
    if (!contract.finalVersionId) {
      throw Object.assign(
        new Error('A version must be locked as "Final for Approval" before submitting for approval.'),
        { status: 400 }
      );
    }

    const rule = this.matchRuleForContract(contract);
    const resolvedSteps = [];

    for (const s of rule.steps || []) {
      const resolved = this.resolveApproverUser(s, contract);
      if (!resolved) {
        throw Object.assign(
          new Error(`No active approver found for step "${s.label || s.approverRole}".`),
          { status: 400 }
        );
      }
      resolvedSteps.push({
        id: generateId('step'),
        stepOrder: Number(s.stepOrder || 1),
        mode: s.mode || 'sequential',
        label: s.label || s.approverRole,
        approverId: resolved.user.id,
        approverName: resolved.user.name,
        approverEmail: resolved.user.email,
        approverRole: resolved.user.role,
        delegatedFrom: resolved.delegatedFrom,
        slaHours: Number(s.slaHours || 48),
        status: 'waiting',
        decision: null,
        comment: '',
        assignedAt: null,
        decidedAt: null
      });
    }

    // Separation of duties check (AP-10 / BR-09): ensure at least the final step is not requester/owner
    const maxOrder = Math.max(...resolvedSteps.map((s) => s.stepOrder));
    const finalSteps = resolvedSteps.filter((s) => s.stepOrder === maxOrder);
    if (
      finalSteps.every(
        (s) => s.approverId === contract.requesterId || s.approverId === contract.ownerId
      )
    ) {
      throw Object.assign(
        new Error(
          'Separation of duties violation (BR-09): requester or contract owner cannot be the sole/final approver.'
        ),
        { status: 400 }
      );
    }

    // Activate lowest stepOrder
    const minOrder = Math.min(...resolvedSteps.map((s) => s.stepOrder));
    const now = new Date().toISOString();
    for (const step of resolvedSteps) {
      if (step.stepOrder === minOrder) {
        step.status = 'pending';
        step.assignedAt = now;
      }
    }

    const existingApprovalData = this.storage.readJsonSync(`contracts/${contract.id}/approvals.json`, {
      activeRun: null,
      history: []
    });

    const run = {
      id: generateId('aprun'),
      ruleId: rule.id,
      ruleName: rule.name,
      ruleSnapshot: rule,
      startedBy: actor.id,
      startedAt: now,
      status: 'In Progress',
      steps: resolvedSteps
    };

    const nextApprovalData = {
      activeRun: run,
      history: existingApprovalData.activeRun
        ? [existingApprovalData.activeRun, ...(existingApprovalData.history || [])]
        : existingApprovalData.history || []
    };

    await this.storage.writeJson(`contracts/${contract.id}/approvals.json`, nextApprovalData);

    // Notify pending approvers
    for (const step of resolvedSteps.filter((s) => s.status === 'pending')) {
      await this.notifications.notifyUser({
        userId: step.approverId,
        eventType: 'approval_required',
        title: `Approval required: ${contract.referenceId}`,
        message: `${contract.title} (${contract.currency} ${contract.value}) is awaiting your approval at step "${step.label}".`,
        link: `#/contracts/${contract.id}`
      });
    }

    return run;
  }

  async decideStep({ contract, stepId, decision, comment, actor }) {
    if (!['approve', 'reject', 'send_back'].includes(decision)) {
      throw Object.assign(new Error('Invalid decision. Must be approve, reject, or send_back.'), {
        status: 400
      });
    }
    if ((decision === 'reject' || decision === 'send_back') && !String(comment || '').trim()) {
      throw Object.assign(new Error('A comment is mandatory when rejecting or sending back.'), {
        status: 400
      });
    }

    const approvalPath = `contracts/${contract.id}/approvals.json`;
    const data = this.storage.readJsonSync(approvalPath, { activeRun: null, history: [] });
    if (!data.activeRun) {
      throw Object.assign(new Error('No active approval workflow for this contract.'), { status: 400 });
    }

    const run = data.activeRun;
    const step = run.steps.find((s) => s.id === stepId) || run.steps.find((s) => s.status === 'pending' && s.approverId === actor.id);
    if (!step) {
      throw Object.assign(new Error('Pending approval step not found.'), { status: 404 });
    }
    if (step.status !== 'pending') {
      throw Object.assign(new Error('This approval step is not currently pending.'), { status: 400 });
    }
    if (step.approverId !== actor.id && actor.role !== 'Admin') {
      throw Object.assign(new Error('You are not assigned to this approval step.'), { status: 403 });
    }

    // Strict separation of duties on decision (AP-10 / BR-09)
    if (actor.id === contract.requesterId || actor.id === contract.ownerId) {
      throw Object.assign(
        new Error('Separation of duties (BR-09): you cannot approve your own requested or owned contract.'),
        { status: 403 }
      );
    }

    const now = new Date().toISOString();
    step.decidedAt = now;
    step.comment = String(comment || '').trim();
    step.decidedBy = actor.id;

    let newContractStatus = contract.status;

    if (decision === 'approve') {
      step.status = 'approved';
      step.decision = 'Approved';

      const currentOrder = step.stepOrder;
      const sameOrderPending = run.steps.some(
        (s) => s.stepOrder === currentOrder && s.status !== 'approved'
      );

      if (!sameOrderPending) {
        const remainingOrders = run.steps
          .filter((s) => s.stepOrder > currentOrder && s.status === 'waiting')
          .map((s) => s.stepOrder);
        if (remainingOrders.length > 0) {
          const nextOrder = Math.min(...remainingOrders);
          for (const nextStep of run.steps.filter((s) => s.stepOrder === nextOrder)) {
            nextStep.status = 'pending';
            nextStep.assignedAt = now;
            await this.notifications.notifyUser({
              userId: nextStep.approverId,
              eventType: 'approval_required',
              title: `Approval required: ${contract.referenceId}`,
              message: `${contract.title} has moved to your step "${nextStep.label}".`,
              link: `#/contracts/${contract.id}`
            });
          }
        } else {
          run.status = 'Approved';
          run.completedAt = now;
          newContractStatus = 'Approved';
          await this.notifications.notifyUser({
            userId: contract.ownerId || contract.requesterId,
            eventType: 'contract_approved',
            title: `Approved: ${contract.referenceId}`,
            message: `${contract.title} has completed all approvals and is ready for signature.`,
            link: `#/contracts/${contract.id}`
          });
        }
      }
    } else if (decision === 'reject') {
      step.status = 'rejected';
      step.decision = 'Rejected';
      run.status = 'Rejected';
      run.completedAt = now;
      newContractStatus = 'Rejected';
      for (const s of run.steps) {
        if (s.status === 'pending' || s.status === 'waiting') s.status = 'cancelled';
      }
      await this.notifications.notifyUser({
        userId: contract.ownerId || contract.requesterId,
        eventType: 'contract_rejected',
        title: `Rejected: ${contract.referenceId}`,
        message: `${contract.title} was rejected by ${actor.name}: ${step.comment}`,
        link: `#/contracts/${contract.id}`
      });
    } else if (decision === 'send_back') {
      step.status = 'sent_back';
      step.decision = 'Sent Back';
      run.status = 'Sent Back';
      run.completedAt = now;
      newContractStatus = 'In Review and Negotiation';
      for (const s of run.steps) {
        if (s.status === 'pending' || s.status === 'waiting') s.status = 'cancelled';
      }
      await this.notifications.notifyUser({
        userId: contract.ownerId || contract.requesterId,
        eventType: 'contract_sent_back',
        title: `Sent back: ${contract.referenceId}`,
        message: `${contract.title} was sent back by ${actor.name}: ${step.comment}`,
        link: `#/contracts/${contract.id}`
      });
    }

    const updatedData =
      newContractStatus === 'Rejected' || newContractStatus === 'In Review and Negotiation'
        ? { activeRun: null, history: [run, ...(data.history || [])] }
        : { activeRun: run, history: data.history || [] };

    await this.storage.writeJson(approvalPath, updatedData);
    return { run, newContractStatus };
  }

  async invalidateApprovals(contract, actor, reason) {
    const approvalPath = `contracts/${contract.id}/approvals.json`;
    const data = this.storage.readJsonSync(approvalPath, { activeRun: null, history: [] });
    if (!data.activeRun) return false;

    const run = {
      ...data.activeRun,
      status: 'Invalidated',
      invalidatedReason: reason,
      invalidatedBy: actor.id,
      completedAt: new Date().toISOString()
    };
    for (const s of run.steps) {
      if (s.status === 'pending' || s.status === 'waiting') s.status = 'cancelled';
    }
    await this.storage.writeJson(approvalPath, {
      activeRun: null,
      history: [run, ...(data.history || [])]
    });
    return true;
  }
}

module.exports = { WorkflowService };
