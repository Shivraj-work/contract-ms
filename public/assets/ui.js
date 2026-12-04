// Shared Ledger UI helpers: theme, badge tones with leading dots, focus trap, count-up
(function () {
  const FOCUSABLE = 'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

  window.cmsUI = {
    getTheme() {
      return document.documentElement.classList.contains('dark') ? 'dark' : 'light';
    },

    setTheme(theme) {
      const isDark = theme === 'dark';
      document.documentElement.classList.toggle('dark', isDark);
      try {
        localStorage.setItem('cms-theme', isDark ? 'dark' : 'light');
      } catch {}
      return isDark ? 'dark' : 'light';
    },

    badgeTone(status) {
      const s = String(status || '');
      const map = {
        'Draft': 'bg-sky-50 text-sky-800 ring-sky-200/80 dark:bg-sky-950/60 dark:text-sky-300 dark:ring-sky-800/70',
        'Request Submitted': 'bg-sky-50 text-sky-800 ring-sky-200/80 dark:bg-sky-950/60 dark:text-sky-300 dark:ring-sky-800/70',
        'In Drafting': 'bg-brand-50 text-brand-700 ring-brand-200/80 dark:bg-brand-950/70 dark:text-brand-300 dark:ring-brand-800/70',
        'In Review and Negotiation': 'bg-amber-50 text-amber-800 ring-amber-200/80 dark:bg-amber-950/60 dark:text-amber-300 dark:ring-amber-800/70',
        'In Approval': 'bg-amber-50 text-amber-800 ring-amber-300/80 dark:bg-amber-950/60 dark:text-amber-300 dark:ring-amber-700/70',
        'Approved': 'bg-emerald-50 text-emerald-800 ring-emerald-200/80 dark:bg-emerald-950/60 dark:text-emerald-300 dark:ring-emerald-800/70',
        'Sent for Signature': 'bg-brand-50 text-brand-700 ring-brand-200/80 dark:bg-brand-950/70 dark:text-brand-300 dark:ring-brand-800/70',
        'Executed (Active)': 'bg-emerald-50 text-emerald-800 ring-emerald-200/80 dark:bg-emerald-950/60 dark:text-emerald-300 dark:ring-emerald-800/70',
        'Expiring': 'bg-amber-50 text-amber-900 ring-amber-300 dark:bg-amber-950/60 dark:text-amber-300 dark:ring-amber-700',
        'Renewed': 'bg-brand-50 text-brand-700 ring-brand-200/80 dark:bg-brand-950/70 dark:text-brand-300 dark:ring-brand-800/70',
        'Expired': 'bg-rose-50 text-rose-800 ring-rose-200/80 dark:bg-rose-950/60 dark:text-rose-300 dark:ring-rose-800/70',
        'Terminated': 'bg-rose-50 text-rose-800 ring-rose-200/80 dark:bg-rose-950/60 dark:text-rose-300 dark:ring-rose-800/70',
        'Rejected': 'bg-rose-50 text-rose-800 ring-rose-200/80 dark:bg-rose-950/60 dark:text-rose-300 dark:ring-rose-800/70',
        'Cancelled': 'bg-stone-100 text-stone-700 ring-stone-300/80 dark:bg-stone-900 dark:text-stone-400 dark:ring-stone-700',
        'Archived': 'bg-stone-100 text-stone-700 ring-stone-300/80 dark:bg-stone-900 dark:text-stone-400 dark:ring-stone-700'
      };
      return map[s] || map['Cancelled'];
    },

    badgeDot(status) {
      const s = String(status || '');
      if (['Executed (Active)', 'Approved'].includes(s)) return 'bg-emerald-600 dark:bg-emerald-400';
      if (['Expiring', 'In Review and Negotiation', 'In Approval'].includes(s)) return 'bg-amber-600 dark:bg-amber-400';
      if (['Expired', 'Terminated', 'Rejected'].includes(s)) return 'bg-rose-600 dark:bg-rose-400';
      if (['Draft', 'Request Submitted'].includes(s)) return 'bg-sky-600 dark:bg-sky-400';
      if (['In Drafting', 'Sent for Signature', 'Renewed'].includes(s)) return 'bg-brand-600 dark:bg-brand-400';
      return 'bg-stone-500';
    },

    toneClass(tone) {
      const tones = {
        gray: 'bg-stone-100 text-stone-700 ring-stone-300/80 dark:bg-stone-900 dark:text-stone-300 dark:ring-stone-700',
        green: 'bg-emerald-50 text-emerald-800 ring-emerald-200/80 dark:bg-emerald-950/60 dark:text-emerald-300 dark:ring-emerald-800/70',
        red: 'bg-rose-50 text-rose-800 ring-rose-200/80 dark:bg-rose-950/60 dark:text-rose-300 dark:ring-rose-800/70',
        amber: 'bg-amber-50 text-amber-800 ring-amber-200/80 dark:bg-amber-950/60 dark:text-amber-300 dark:ring-amber-800/70',
        blue: 'bg-sky-50 text-sky-800 ring-sky-200/80 dark:bg-sky-950/60 dark:text-sky-300 dark:ring-sky-800/70',
        brand: 'bg-brand-50 text-brand-700 ring-brand-200/80 dark:bg-brand-950/70 dark:text-brand-300 dark:ring-brand-800/70'
      };
      return tones[tone] || tones.gray;
    },

    relativeTime(iso) {
      if (!iso) return '';
      const diffSec = Math.floor((Date.now() - new Date(iso).getTime()) / 1000);
      if (diffSec < 60) return 'just now';
      if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
      if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
      if (diffSec < 86400 * 30) return `${Math.floor(diffSec / 86400)}d ago`;
      return iso.slice(0, 10);
    },

    initials(name) {
      return String(name || '?')
        .trim()
        .split(/\s+/)
        .slice(0, 2)
        .map((p) => p[0]?.toUpperCase() || '')
        .join('') || '?';
    },

    greeting(name) {
      const hr = new Date().getHours();
      const first = String(name || 'there').trim().split(/\s+/)[0];
      const part = hr < 12 ? 'Good morning' : hr < 17 ? 'Good afternoon' : 'Good evening';
      return `${part}, ${first}`;
    },

    countUp(targetVal, onUpdate, durationMs = 550) {
      const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      const target = Number(targetVal || 0);
      if (reduced || target === 0) {
        onUpdate(target);
        return;
      }
      const start = performance.now();
      const step = (now) => {
        const t = Math.min(1, (now - start) / durationMs);
        const eased = 1 - Math.pow(1 - t, 3);
        onUpdate(Math.round(target * eased));
        if (t < 1) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    },

    trapFocus(modalEl, onEscape) {
      if (!modalEl) return () => {};
      const prevFocused = document.activeElement;
      const prevOverflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';

      const handleKeyDown = (e) => {
        if (e.key === 'Escape') {
          e.preventDefault();
          onEscape?.();
          return;
        }
        if (e.key === 'Tab') {
          const focusables = Array.from(modalEl.querySelectorAll(FOCUSABLE)).filter(
            (el) => el.offsetParent !== null
          );
          if (!focusables.length) return;
          const first = focusables[0];
          const last = focusables[focusables.length - 1];
          if (e.shiftKey && document.activeElement === first) {
            e.preventDefault();
            last.focus();
          } else if (!e.shiftKey && document.activeElement === last) {
            e.preventDefault();
            first.focus();
          }
        }
      };

      document.addEventListener('keydown', handleKeyDown);
      return () => {
        document.removeEventListener('keydown', handleKeyDown);
        document.body.style.overflow = prevOverflow;
        if (prevFocused && typeof prevFocused.focus === 'function') {
          prevFocused.focus();
        }
      };
    }
  };
})();
