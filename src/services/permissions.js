const ROLES = ['Admin', 'Legal', 'Requester', 'Approver', 'Viewer', 'Auditor'];

function canViewContract(user, contract, pendingApproverIds = []) {
  if (!user || !contract) return false;
  if (contract.archived && user.role !== 'Admin' && user.role !== 'Auditor') {
    return false;
  }

  const conf = contract.confidentiality || 'Standard';

  if (conf === 'Confidential') {
    if (user.role === 'Admin' || user.role === 'Auditor') return true;
    const named = new Set([
      contract.ownerId,
      contract.requesterId,
      ...(contract.confidentialUsers || []),
      ...pendingApproverIds
    ]);
    return named.has(user.id);
  }

  if (conf === 'Restricted') {
    if (user.role === 'Admin' || user.role === 'Legal' || user.role === 'Auditor') return true;
    if (
      contract.ownerId === user.id ||
      contract.requesterId === user.id ||
      pendingApproverIds.includes(user.id)
    ) {
      return true;
    }
    return Boolean(user.department && contract.department && user.department === contract.department);
  }

  // Standard
  if (user.role === 'Admin' || user.role === 'Legal' || user.role === 'Auditor') return true;
  if (
    contract.ownerId === user.id ||
    contract.requesterId === user.id ||
    pendingApproverIds.includes(user.id)
  ) {
    return true;
  }
  if (user.role === 'Viewer') {
    return !user.department || !contract.department || user.department === contract.department;
  }
  if (user.role === 'Requester' || user.role === 'Approver') {
    return Boolean(user.department && contract.department && user.department === contract.department);
  }
  return false;
}

function canEditContract(user, contract) {
  if (!user || !contract) return false;
  if (contract.archived) return false;
  if (user.role === 'Legal') return true;
  if (user.role === 'Admin') return true;
  if (
    user.role === 'Requester' &&
    contract.requesterId === user.id &&
    (contract.status === 'Draft' || contract.status === 'Request Submitted')
  ) {
    return true;
  }
  return false;
}

function canManageTemplates(user) {
  return user && (user.role === 'Legal' || user.role === 'Admin');
}

function canAdminister(user) {
  return user && user.role === 'Admin';
}

function canViewAudit(user) {
  return user && (user.role === 'Admin' || user.role === 'Auditor');
}

module.exports = {
  ROLES,
  canViewContract,
  canEditContract,
  canManageTemplates,
  canAdminister,
  canViewAudit
};
