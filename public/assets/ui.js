// Shared UI helpers: theme, confirm dialog, focus trap, count-up, confetti celebration, badges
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
      } catch {
        // ignore storage restrictions
      }
      return isDark ? 'dark' : 'light';
    },

    badgeTone(status) {
      const s = String(status || '');
      const map = {
        'Draft': 'bg-slate-100 text-slate-700 ring-slate-300/70 dark:bg-slate-800 dark:text-slate-300 dark:ring-slate-700',
        'Request Submitted': 'bg-sky-50 text-sky-700 ring-sky-200 dark:bg-sky-950/60 dark:text-sky-300 dark:ring-sky-800',
        'In Drafting': 'bg-indigo-50 text-indigo-700 ring-indigo-200 dark:bg-indigo-950/60 dark:text-indigo-300 dark:ring-indigo-800',
        'In Review and Negotiation': 'bg-amber-50 text-amber-800 ring-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:ring-amber-800',
        'In Approval': 'bg-violet-50 text-violet-700 ring-violet-200 dark:bg-violet-950/60 dark:text-violet-300 dark:ring-violet-800',
        'Approved': 'bg-emerald-50 text-emerald-700 ring-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:ring-emerald-800',
        'Sent for Signature': 'bg-sky-50 text-sky-700 ring-sky-200 dark:bg-sky-950/60 dark:text-sky-300 dark:ring-sky-800',
        'Executed (Active)': 'bg-emerald-50 text-emerald-700 ring-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:ring-emerald-800',
        'Expiring': 'bg-amber-50 text-amber-800 ring-amber-300 dark:bg-amber-950/60 dark:text-amber-300 dark:ring-amber-700',
        'Renewed': 'bg-indigo-50 text-indigo-700 ring-indigo-200 dark:bg-indigo-950/60 dark:text-indigo-300 dark:ring-indigo-800',
        'Expired': 'bg-rose-50 text-rose-700 ring-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:ring-rose-800',
        'Terminated': 'bg-rose-50 text-rose-700 ring-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:ring-rose-800',
        'Rejected': 'bg-rose-50 text-rose-700 ring-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:ring-rose-800',
        'Cancelled': 'bg-slate-100 text-slate-600 ring-slate-300/70 dark:bg-slate-800 dark:text-slate-400 dark:ring-slate-700',
        'Archived': 'bg-slate-100 text-slate-600 ring-slate-300/70 dark:bg-slate-800 dark:text-slate-400 dark:ring-slate-700'
      };
      return map[s] || map['Draft'];
    },

    toneClass(tone) {
      const tones = {
        gray: 'bg-slate-100 text-slate-700 ring-slate-300/70 dark:bg-slate-800 dark:text-slate-300 dark:ring-slate-700',
        green: 'bg-emerald-50 text-emerald-700 ring-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:ring-emerald-800',
        red: 'bg-rose-50 text-rose-700 ring-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:ring-rose-800',
        amber: 'bg-amber-50 text-amber-800 ring-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:ring-amber-800',
        blue: 'bg-sky-50 text-sky-700 ring-sky-200 dark:bg-sky-950/60 dark:text-sky-300 dark:ring-sky-800',
        purple: 'bg-violet-50 text-violet-700 ring-violet-200 dark:bg-violet-950/60 dark:text-violet-300 dark:ring-violet-800'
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

    countUp(targetVal, onUpdate, durationMs = 700) {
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
    },

    confettiBurst() {
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      const colors = ['#4f46e5', '#10b981', '#f59e0b', '#0ea5e9', '#8b5cf6'];
      const container = document.createElement('div');
      container.setAttribute('aria-hidden', 'true');
      container.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:100;overflow:hidden;';
      document.body.appendChild(container);

      for (let i = 0; i < 32; i++) {
        const p = document.createElement('span');
        const angle = (Math.PI * 2 * i) / 32 + (Math.random() - 0.5) * 0.3;
        const dist = 80 + Math.random() * 140;
        const dx = Math.cos(angle) * dist;
        const dy = Math.sin(angle) * dist - 40;
        const size = 6 + Math.random() * 5;
        p.style.cssText = `position:absolute;left:50%;top:42%;width:${size}px;height:${size}px;border-radius:2px;background:${colors[i % colors.length]};transform:translate(-50%,-50%);transition:transform 0.85s cubic-bezier(0.2,0.8,0.2,1),opacity 0.85s ease-out;`;
        container.appendChild(p);
        requestAnimationFrame(() => {
          p.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) rotate(${Math.random() * 360}deg)`;
          p.style.opacity = '0';
        });
      }
      setTimeout(() => container.remove(), 950);
    }
  };
})();
