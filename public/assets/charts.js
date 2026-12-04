// Lazy-loaded, CSS-variable-themed interactive SVG charts for the CMS Dashboard

function cssVar(name, fallback) {
  const val = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return val || fallback;
}

function escapeHtml(s) {
  return String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function ensureTooltip(container) {
  let tip = container.querySelector('.cms-chart-tip');
  if (!tip) {
    container.style.position = 'relative';
    tip = document.createElement('div');
    tip.className = 'cms-chart-tip pointer-events-none hidden absolute z-20 px-2.5 py-1.5 rounded-lg text-xs font-medium shadow-lg border border-slate-200 bg-white text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100';
    container.appendChild(tip);
  }
  return tip;
}

export function renderAreaChart(container, series, onClickPoint) {
  if (!container) return;
  if (!series || series.length === 0) {
    container.innerHTML = '<div class="h-52 flex items-center justify-center text-xs text-slate-400">No contracts in selected range</div>';
    return;
  }

  const w = 480;
  const h = 210;
  const pad = { top: 16, right: 16, bottom: 28, left: 32 };
  const innerW = w - pad.left - pad.right;
  const innerH = h - pad.top - pad.bottom;
  const maxVal = Math.max(1, ...series.map((d) => d.count));

  const accent = cssVar('--chart-1', '#4f46e5');
  const grid = cssVar('--chart-grid', '#e2e8f0');
  const textCol = cssVar('--chart-text', '#64748b');

  const pts = series.map((d, i) => {
    const x = pad.left + (series.length === 1 ? innerW / 2 : (i / (series.length - 1)) * innerW);
    const y = pad.top + innerH - (d.count / maxVal) * innerH;
    return { ...d, x, y };
  });

  const linePath = pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
  const areaPath = `${linePath} L${pts[pts.length - 1].x.toFixed(1)},${pad.top + innerH} L${pts[0].x.toFixed(1)},${pad.top + innerH} Z`;

  const gridLines = [0, 0.5, 1]
    .map((f) => {
      const y = (pad.top + innerH - f * innerH).toFixed(1);
      const label = Math.round(f * maxVal);
      return `<line x1="${pad.left}" y1="${y}" x2="${w - pad.right}" y2="${y}" stroke="${grid}" stroke-dasharray="3 3" />
              <text x="${pad.left - 6}" y="${Number(y) + 4}" text-anchor="end" font-size="10" fill="${textCol}">${label}</text>`;
    })
    .join('');

  const xLabels = pts
    .filter((_, i) => series.length <= 7 || i % Math.ceil(series.length / 6) === 0 || i === series.length - 1)
    .map((p) => `<text x="${p.x.toFixed(1)}" y="${h - 8}" text-anchor="middle" font-size="10" fill="${textCol}">${escapeHtml(p.label)}</text>`)
    .join('');

  const dots = pts
    .map(
      (p, idx) => `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="4.5" fill="${accent}" stroke="white" stroke-width="1.5" class="cursor-pointer transition-transform hover:scale-125" data-idx="${idx}" />`
    )
    .join('');

  container.innerHTML = `
    <svg viewBox="0 0 ${w} ${h}" class="w-full h-52 overflow-visible" role="img" aria-label="Contracts created over time">
      <defs>
        <linearGradient id="cmsAreaGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="${accent}" stop-opacity="0.28" />
          <stop offset="100%" stop-color="${accent}" stop-opacity="0.02" />
        </linearGradient>
      </defs>
      ${gridLines}
      <path d="${areaPath}" fill="url(#cmsAreaGrad)" class="cms-fade-up" />
      <path d="${linePath}" fill="none" stroke="${accent}" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" />
      ${xLabels}
      ${dots}
    </svg>`;

  const tip = ensureTooltip(container);
  container.querySelectorAll('circle[data-idx]').forEach((el) => {
    const idx = Number(el.dataset.idx);
    const p = pts[idx];
    el.addEventListener('mouseenter', (e) => {
      tip.textContent = `${p.label}: ${p.count} contract${p.count === 1 ? '' : 's'}`;
      tip.classList.remove('hidden');
      tip.style.left = `${Math.min(container.clientWidth - 130, Math.max(8, e.offsetX - 40))}px`;
      tip.style.top = `${Math.max(4, e.offsetY - 36)}px`;
    });
    el.addEventListener('mouseleave', () => tip.classList.add('hidden'));
    el.addEventListener('click', () => onClickPoint?.(p));
  });
}

export function renderDonutChart(container, slices, onClickSlice) {
  if (!container) return;
  const total = (slices || []).reduce((acc, s) => acc + s.value, 0);
  if (total === 0) {
    container.innerHTML = '<div class="h-52 flex items-center justify-center text-xs text-slate-400">No contracts to display</div>';
    return;
  }

  const palette = [
    cssVar('--chart-1', '#4f46e5'),
    cssVar('--chart-2', '#10b981'),
    cssVar('--chart-3', '#f59e0b'),
    cssVar('--chart-4', '#0ea5e9'),
    cssVar('--chart-5', '#8b5cf6'),
    cssVar('--chart-danger', '#f43f5e')
  ];

  const r = 60;
  const cx = 80;
  const cy = 85;
  const circ = 2 * Math.PI * r;
  let offset = 0;

  const arcs = slices
    .map((s, i) => {
      const len = (s.value / total) * circ;
      const color = palette[i % palette.length];
      const svg = `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${color}" stroke-width="22"
        stroke-dasharray="${len.toFixed(2)} ${(circ - len).toFixed(2)}"
        stroke-dashoffset="${(-offset).toFixed(2)}"
        transform="rotate(-90 ${cx} ${cy})"
        class="cursor-pointer transition-opacity hover:opacity-80"
        data-idx="${i}" />`;
      offset += len;
      return svg;
    })
    .join('');

  const legend = slices
    .map((s, i) => {
      const color = palette[i % palette.length];
      return `<button type="button" data-idx="${i}" class="w-full flex items-center justify-between gap-2 text-xs py-1 px-2 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 text-left cursor-pointer">
        <span class="flex items-center gap-2 truncate">
          <span class="w-2.5 h-2.5 rounded-full shrink-0" style="background:${color}"></span>
          <span class="truncate text-slate-700 dark:text-slate-300">${escapeHtml(s.label)}</span>
        </span>
        <span class="font-semibold tabular-nums text-slate-900 dark:text-slate-100">${s.value}</span>
      </button>`;
    })
    .join('');

  container.innerHTML = `
    <div class="grid grid-cols-1 sm:grid-cols-2 items-center gap-3">
      <svg viewBox="0 0 160 170" class="w-40 h-44 mx-auto" role="img" aria-label="Contracts by status">
        ${arcs}
        <text x="${cx}" y="${cy - 2}" text-anchor="middle" font-size="22" font-weight="700" fill="currentColor" class="text-slate-900 dark:text-white">${total}</text>
        <text x="${cx}" y="${cy + 16}" text-anchor="middle" font-size="10" fill="${cssVar('--chart-text', '#64748b')}">Contracts</text>
      </svg>
      <div class="space-y-0.5 max-h-48 overflow-y-auto">${legend}</div>
    </div>`;

  container.querySelectorAll('[data-idx]').forEach((el) => {
    const slice = slices[Number(el.dataset.idx)];
    el.addEventListener('click', () => onClickSlice?.(slice));
  });
}

export function renderHorizontalBars(container, rows, formatVal, onClickRow) {
  if (!container) return;
  if (!rows || rows.length === 0) {
    container.innerHTML = '<div class="h-52 flex items-center justify-center text-xs text-slate-400">No valuation data</div>';
    return;
  }

  const max = Math.max(1, ...rows.map((r) => r.value));
  const palette = [
    cssVar('--chart-1', '#4f46e5'),
    cssVar('--chart-4', '#0ea5e9'),
    cssVar('--chart-2', '#10b981'),
    cssVar('--chart-5', '#8b5cf6'),
    cssVar('--chart-3', '#f59e0b')
  ];

  container.innerHTML = `<div class="space-y-3 py-1">
    ${rows
      .slice(0, 6)
      .map((r, i) => {
        const pct = Math.max(4, Math.round((r.value / max) * 100));
        const color = palette[i % palette.length];
        return `<button type="button" data-idx="${i}" class="w-full text-left group cursor-pointer">
          <div class="flex items-center justify-between text-xs mb-1">
            <span class="font-medium text-slate-700 dark:text-slate-300 group-hover:text-indigo-600 dark:group-hover:text-indigo-400 truncate">${escapeHtml(r.label)}</span>
            <span class="font-semibold tabular-nums text-slate-900 dark:text-slate-100">${escapeHtml(formatVal(r.value))}</span>
          </div>
          <div class="h-2.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
            <div class="h-full rounded-full cms-grow" style="width:${pct}%;background:${color};animation-delay:${i * 60}ms"></div>
          </div>
        </button>`;
      })
      .join('')}
  </div>`;

  container.querySelectorAll('button[data-idx]').forEach((el) => {
    const row = rows[Number(el.dataset.idx)];
    el.addEventListener('click', () => onClickRow?.(row));
  });
}

export function renderExpiryTimeline(container, months, onClickMonth) {
  if (!container) return;
  if (!months || months.length === 0) {
    container.innerHTML = '<div class="h-52 flex items-center justify-center text-xs text-slate-400">No upcoming expiries in next 12 months</div>';
    return;
  }

  const w = 480;
  const h = 210;
  const pad = { top: 18, right: 12, bottom: 28, left: 28 };
  const innerW = w - pad.left - pad.right;
  const innerH = h - pad.top - pad.bottom;
  const maxVal = Math.max(1, ...months.map((m) => m.count));
  const barCol = cssVar('--chart-3', '#f59e0b');
  const grid = cssVar('--chart-grid', '#e2e8f0');
  const textCol = cssVar('--chart-text', '#64748b');

  const slotW = innerW / months.length;
  const barW = Math.min(26, slotW * 0.62);

  const gridLines = [0, 0.5, 1]
    .map((f) => {
      const y = (pad.top + innerH - f * innerH).toFixed(1);
      return `<line x1="${pad.left}" y1="${y}" x2="${w - pad.right}" y2="${y}" stroke="${grid}" stroke-dasharray="3 3" />`;
    })
    .join('');

  const bars = months
    .map((m, i) => {
      const barH = m.count > 0 ? Math.max(6, (m.count / maxVal) * innerH) : 2;
      const x = pad.left + i * slotW + (slotW - barW) / 2;
      const y = pad.top + innerH - barH;
      const opacity = m.count > 0 ? '0.92' : '0.22';
      return `<g class="cursor-pointer" data-idx="${i}">
        <rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${barW.toFixed(1)}" height="${barH.toFixed(1)}" rx="5" fill="${barCol}" opacity="${opacity}" />
        <text x="${(x + barW / 2).toFixed(1)}" y="${h - 8}" text-anchor="middle" font-size="9.5" fill="${textCol}">${escapeHtml(m.shortLabel)}</text>
      </g>`;
    })
    .join('');

  container.innerHTML = `
    <svg viewBox="0 0 ${w} ${h}" class="w-full h-52" role="img" aria-label="Contracts expiring over next 12 months">
      ${gridLines}
      ${bars}
    </svg>`;

  const tip = ensureTooltip(container);
  container.querySelectorAll('g[data-idx]').forEach((el) => {
    const m = months[Number(el.dataset.idx)];
    el.addEventListener('mouseenter', (e) => {
      tip.textContent = `${m.label}: ${m.count} expiring`;
      tip.classList.remove('hidden');
      tip.style.left = `${Math.min(container.clientWidth - 130, Math.max(8, e.offsetX - 40))}px`;
      tip.style.top = `${Math.max(4, e.offsetY - 36)}px`;
    });
    el.addEventListener('mouseleave', () => tip.classList.add('hidden'));
    el.addEventListener('click', () => onClickMonth?.(m));
  });
}
