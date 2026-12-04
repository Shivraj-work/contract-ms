function computeNoticeDeadline(endDateStr, noticePeriodDays) {
  if (!endDateStr) return '';
  const end = new Date(`${endDateStr}T00:00:00Z`);
  if (Number.isNaN(end.getTime())) return '';
  const days = Number(noticePeriodDays || 0);
  if (days <= 0) return endDateStr;
  end.setUTCDate(end.getUTCDate() - days);
  return end.toISOString().slice(0, 10);
}

function daysBetween(fromDateStr, toDateStr) {
  const from = new Date(`${fromDateStr}T00:00:00Z`);
  const to = new Date(`${toDateStr}T00:00:00Z`);
  return Math.ceil((to.getTime() - from.getTime()) / (1000 * 60 * 60 * 24));
}

class LifecycleService {
  constructor(storage, notificationService, searchIndex) {
    this.storage = storage;
    this.notifications = notificationService;
    this.searchIndex = searchIndex;
  }

  async runDailySweep({ nowDate = new Date() } = {}) {
    const todayStr = nowDate.toISOString().slice(0, 10);
    const settings = this.storage.getSettings();
    const leadDays = (settings.alertLeadDays || [90, 60, 30]).map(Number).sort((a, b) => b - a);
    const maxLead = leadDays[0] || 90;
    const sigReminderDays = Number(settings.signatureReminderDays || 7);

    const ids = this.storage.listSubdirsSync('contracts');
    const summary = { checked: 0, transitionedToExpiring: 0, transitionedToExpired: 0, alertsSent: 0 };

    for (const id of ids) {
      const rel = `contracts/${id}/contract.json`;
      const contract = this.storage.readJsonSync(rel, null);
      if (!contract || contract.archived) continue;
      summary.checked++;

      let changed = false;
      const beforeStatus = contract.status;

      // Signature delay alert (SG-08)
      if (contract.status === 'Sent for Signature' && contract.sentForSignatureAt) {
        const sentDate = contract.sentForSignatureAt.slice(0, 10);
        const elapsed = daysBetween(sentDate, todayStr);
        if (elapsed >= sigReminderDays && !contract.signatureReminderSentOn?.includes(todayStr)) {
          await this.notifications.notifyUser({
            userId: contract.ownerId || contract.requesterId,
            eventType: 'signature_overdue',
            title: `Signature pending ${elapsed} days: ${contract.referenceId}`,
            message: `${contract.title} has been Sent for Signature since ${sentDate}.`,
            link: `#/contracts/${contract.id}`
          });
          contract.signatureReminderSentOn = [...(contract.signatureReminderSentOn || []), todayStr];
          summary.alertsSent++;
          changed = true;
        }
      }

      // Expiry / Notice period checks for Executed (Active) and Expiring
      if (
        (contract.status === 'Executed (Active)' || contract.status === 'Expiring') &&
        contract.endDate &&
        contract.renewalType !== 'Evergreen'
      ) {
        const noticeDeadline =
          contract.noticeDeadlineDate ||
          computeNoticeDeadline(contract.endDate, contract.noticePeriodDays);
        contract.noticeDeadlineDate = noticeDeadline;

        const daysToEnd = daysBetween(todayStr, contract.endDate);
        const daysToNotice = noticeDeadline ? daysBetween(todayStr, noticeDeadline) : daysToEnd;
        const targetDays = Math.min(daysToEnd, daysToNotice);

        if (daysToEnd < 0) {
          contract.status = 'Expired';
          contract.updatedAt = new Date().toISOString();
          changed = true;
          summary.transitionedToExpired++;
          await this.notifications.notifyUser({
            userId: contract.ownerId || contract.requesterId,
            eventType: 'contract_expired',
            title: `Expired: ${contract.referenceId}`,
            message: `${contract.title} ended on ${contract.endDate}.`,
            link: `#/contracts/${contract.id}`
          });
          summary.alertsSent++;
        } else if (targetDays <= maxLead && contract.status === 'Executed (Active)') {
          contract.status = 'Expiring';
          contract.updatedAt = new Date().toISOString();
          changed = true;
          summary.transitionedToExpiring++;
        }

        // Trigger threshold alerts (90, 60, 30 days)
        if (daysToEnd >= 0) {
          const sentThresholds = new Set(contract.alertsSent || []);
          for (const d of leadDays) {
            if (targetDays <= d && !sentThresholds.has(String(d))) {
              sentThresholds.add(String(d));
              await this.notifications.notifyUser({
                userId: contract.ownerId || contract.requesterId,
                eventType: 'renewal_alert',
                title: `${d}-day deadline alert: ${contract.referenceId}`,
                message:
                  contract.renewalType === 'Auto-renew'
                    ? `${contract.title} auto-renews unless opt-out notice is sent by ${noticeDeadline} (ends ${contract.endDate}).`
                    : `${contract.title} notice deadline is ${noticeDeadline} (ends ${contract.endDate}).`,
                link: `#/contracts/${contract.id}`
              });
              summary.alertsSent++;
              changed = true;
            }
          }
          contract.alertsSent = Array.from(sentThresholds);
        }
      }

      if (changed) {
        const saved = await this.storage.writeJson(rel, contract);
        if (beforeStatus !== saved.status) {
          await this.storage.appendAuditEntry({
            userId: 'scheduler',
            userEmail: 'scheduler@system.local',
            action: 'STATUS_AUTO_TRANSITION',
            recordType: 'Contract',
            recordId: contract.id,
            before: { status: beforeStatus },
            after: { status: saved.status }
          });
        }
        await this.searchIndex.indexContract(saved);
      }
    }

    return summary;
  }
}

module.exports = { LifecycleService, computeNoticeDeadline, daysBetween };
