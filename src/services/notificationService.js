const nodemailer = require('nodemailer');
const { generateId } = require('../utils/crypto');

class NotificationService {
  constructor(storage) {
    this.storage = storage;
  }

  getUserNotifications(userId) {
    return this.storage.readJsonSync(`notifications/${userId}.json`, []);
  }

  async notifyUser({ userId, eventType = 'info', title, message, link = '', sendEmail = true }) {
    if (!userId) return null;
    const item = {
      id: generateId('ntf'),
      userId,
      eventType,
      title,
      message,
      link,
      read: false,
      emailStatus: 'skipped',
      createdAt: new Date().toISOString()
    };

    const user = this.storage.readJsonSync(`users/${userId}.json`, null);
    const settings = this.storage.getSettings();

    if (sendEmail && user && user.email && settings.smtp && settings.smtp.enabled && settings.smtp.host) {
      try {
        const transporter = nodemailer.createTransport({
          host: settings.smtp.host,
          port: Number(settings.smtp.port || 587),
          secure: Boolean(settings.smtp.secure),
          auth: settings.smtp.user
            ? { user: settings.smtp.user, pass: settings.smtp.pass }
            : undefined
        });
        await transporter.sendMail({
          from: settings.smtp.from || 'cms@company.local',
          to: user.email,
          subject: `[CMS] ${title}`,
          text: `${message}\n\n${link ? `Open in CMS: ${link}` : ''}`
        });
        item.emailStatus = 'sent';
      } catch (err) {
        item.emailStatus = 'failed';
        item.emailError = err.message;
        await this.logEmailFailure({
          userId,
          to: user.email,
          subject: `[CMS] ${title}`,
          body: message,
          error: err.message
        });
      }
    }

    const rel = `notifications/${userId}.json`;
    await this.storage.withLock(`notif:${userId}`, async () => {
      const existing = this.storage.readJsonSync(rel, []);
      const updated = [item, ...existing].slice(0, 200);
      this.storage.atomicWriteFileSync(this.storage.safePath(rel), JSON.stringify(updated, null, 2));
    });
    return item;
  }

  async markRead(userId, notificationId = null) {
    const rel = `notifications/${userId}.json`;
    return this.storage.withLock(`notif:${userId}`, async () => {
      const list = this.storage.readJsonSync(rel, []);
      const updated = list.map((n) => {
        if (!notificationId || n.id === notificationId) {
          return { ...n, read: true };
        }
        return n;
      });
      this.storage.atomicWriteFileSync(this.storage.safePath(rel), JSON.stringify(updated, null, 2));
      return updated;
    });
  }

  async logEmailFailure(entry) {
    await this.storage.withLock('notif:emailQueue', async () => {
      const queue = this.storage.readJsonSync('notifications/email_failures.json', []);
      queue.unshift({
        id: generateId('eml'),
        ...entry,
        retries: 0,
        lastAttemptAt: new Date().toISOString()
      });
      this.storage.atomicWriteFileSync(
        this.storage.safePath('notifications/email_failures.json'),
        JSON.stringify(queue.slice(0, 200), null, 2)
      );
    });
  }

  async sendTestEmail(toEmail, customSmtp = null) {
    const settings = this.storage.getSettings();
    const smtp = customSmtp || settings.smtp;
    if (!smtp || !smtp.host) {
      throw new Error('SMTP host is not configured.');
    }
    const transporter = nodemailer.createTransport({
      host: smtp.host,
      port: Number(smtp.port || 587),
      secure: Boolean(smtp.secure),
      auth: smtp.user ? { user: smtp.user, pass: smtp.pass } : undefined
    });
    await transporter.sendMail({
      from: smtp.from || 'cms@company.local',
      to: toEmail,
      subject: '[CMS] Test Email Configuration',
      text: 'This is a test notification from the Contract Management System (CMS).'
    });
    return { ok: true, to: toEmail };
  }
}

module.exports = { NotificationService };
