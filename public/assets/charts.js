// Lazy-loaded Ledger charts: thin teal/amber lines, direct value labels, zero heavy gridlines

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
  let tip = container.querySelector('.ledger-chart-tip');
  if (!tip) {
    container.style.position = 'relative';
    tip = document.createElement('div');
    tip.className = 'ledger-chart-tip pointer-events-none hidden absolute z-20 px-2.5 py-1 rounded-md text-xs font-medium shadow-md border border-line bg-surface text-ink';
    container.appendChild(tip);
  }
  return tip;
}

export function sparklineSvg(values, color = '#0F766E') {
  const pts = values && values.length > 1 ? values : [1, 2, 2, 3, 2, 4];
  const w = 72;
  const h = 24;
  const max = Math.max(1, ...pts);
  const min = Math.min(0, ...pts);
  const span = Math.max(1, max - min);
  const coords = pts.map((v, i) => {
    const x = (i / (pts.length - 1)) * (w - 4) + 2;
    const y = h - 3 - ((v - min) / span) * (h - 6);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });
  return `<svg viewBox="0 0 ${w} ${h}" class="w-12 h-5 shrink-0 overflow-visible" aria-hidden="true">
    <polyline fill="none" stroke="${color}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" points="${coords.join(' ')}" />
  </svg>`;
}

// Horizontal 12-month Expiry Timeline with markers & direct value labels
export function renderExpiryMarkers(container, months, onClickMonth) {
  if (!container) return;
  if (!months || months.length === 0) {
    container.innerHTML = '<div class="h-44 flex items-center justify-center text-xs text-muted">No upcoming expiries in next 12 months</div>';
    return;
  }

  const w = 560;
  const h = 185;
  const pad = { top: 24, right: 18, bottom: 30, left: 18 };
  const innerW = w - pad.left - pad.right;
  const innerH = h - pad.top - pad.bottom;
  const maxVal = Math.max(1, ...months.map((m) => m.count));

  const teal = cssVar('--chart-1', '#0F766E');
  const amber = cssVar('--chart-2', '#D97706');
  const lineCol = cssVar('--chart-grid', '#E7E5E4');
  const textCol = cssVar('--chart-text', '#78716C');

  const pts = months.map((m, i) => {
    const x = pad.left + (i / (months.length - 1)) * innerW;
    const y = pad.top + innerH - (m.count / maxVal) * (innerH - 18);
    return { ...m, x, y };
  });

  const linePath = pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
  const areaPath = `${linePath} L${pts[pts.length - 1].x.toFixed(1)},${pad.top + innerH} L${pts[0].x.toFixed(1)},${pad.top + innerH} Z`;

  const markers = pts
    .map((p, i) => {
      const col = p.count > 0 ? amber : teal;
      const stem = p.count > 0
        ? `<line x1="${p.x.toFixed(1)}" y1="${p.y.toFixed(1)}" x2="${p.x.toFixed(1)}" y2="${pad.top + innerH}" stroke="${amber}" stroke-width="1.2" stroke-dasharray="2 2" opacity="0.65" />`
        : '';
      const label = p.count > 0
        ? `<text x="${p.x.toFixed(1)}" y="${(p.y - 9).toFixed(1)}" text-anchor="middle" font-size="10.5" font-weight="600" fill="${amber}">${p.count}</text>`
        : '';
      return `<g class="cursor-pointer" data-idx="${i}">
        ${stem}
        <circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${p.count > 0 ? 4.5 : 3}" fill="${col}" stroke="var(--color-surface)" stroke-width="1.5" />
        ${label}
        <text x="${p.x.toFixed(1)}" y="${h - 8}" text-anchor="middle" font-size="10" fill="${textCol}">${escapeHtml(p.shortLabel)}</text>
      </g>`;
    })
    .join('');

  container.innerHTML = `
    <svg viewBox="0 0 ${w} ${h}" class="w-full h-48 overflow-visible" role="img" aria-label="12-month contract expiry timeline">
      <defs>
        <linearGradient id="ledgerExpiryArea" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="${teal}" stop-opacity="0.22" />
          <stop offset="100%" stop-color="${amber}" stop-opacity="0.02" />
        </linearGradient>
      </defs>
      <line x1="${pad.left}" y1="${pad.top + innerH}" x2="${w - pad.right}" y2="${pad.top + innerH}" stroke="${lineCol}" stroke-width="1" />
      <path d="${areaPath}" fill="url(#ledgerExpiryArea)" />
      <path d="${linePath}" fill="none" stroke="${teal}" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" />
      ${markers}
    </svg>`;

  const tip = ensureTooltip(container);
  container.querySelectorAll('g[data-idx]').forEach((el) => {
    const m = pts[Number(el.dataset.idx)];
    el.addEventListener('mouseenter', (e) => {
      tip.textContent = `${m.label}: ${m.count} expiring`;
      tip.classList.remove('hidden');
      tip.style.left = `${Math.min(container.clientWidth - 135, Math.max(8, e.offsetX - 42))}px`;
      tip.style.top = `${Math.max(4, e.offsetY - 34)}px`;
    });
    el.addEventListener('mouseleave', () => tip.classList.add('hidden'));
    el.addEventListener('click', () => onClickMonth?.(m));
  });
}

// Radial Status Breakdown with direct counts
export function renderRadialStatus(container, slices, onClickSlice) {
  if (!container) return;
  const total = (slices || []).reduce((acc, s) => acc + s.value, 0);
  if (total === 0) {
    container.innerHTML = '<div class="h-44 flex items-center justify-center text-xs text-muted">No contracts in filter</div>';
    return;
  }

  const palette = [
    cssVar('--chart-1', '#0F766E'),
    cssVar('--chart-2', '#D97706'),
    cssVar('--chart-3', '#14B8A6'),
    cssVar('--chart-4', '#0284C7'),
    cssVar('--chart-danger', '#BE123C')
  ];

  const r = 56;
  const cx = 74;
  const cy = 78;
  const circ = 2 * Math.PI * r;
  let offset = 0;

  const arcs = slices
    .map((s, i) => {
      const len = (s.value / total) * circ;
      const color = palette[i % palette.length];
      const svg = `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${color}" stroke-width="14" stroke-linecap="round"
        stroke-dasharray="${Math.max(0, len - 3).toFixed(2)} ${(circ - Math.max(0, len - 3)).toFixed(2)}"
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
      return `<button type="button" data-idx="${i}" class="w-full flex items-center justify-between gap-2 text-xs py-1 px-2 rounded-md hover:bg-surface-muted text-left cursor-pointer">
        <span class="flex items-center gap-2 truncate">
          <span class="w-2 h-2 rounded-sm shrink-0" style="background:${color}"></span>
          <span class="truncate text-ink">${escapeHtml(s.label)}</span>
        </span>
        <span class="font-semibold tabular-nums text-ink">${s.value}</span>
      </button>`;
    })
    .join('');

  container.innerHTML = `
    <div class="grid grid-cols-1 sm:grid-cols-2 items-center gap-3">
      <svg viewBox="0 0 148 156" class="w-36 h-40 mx-auto" role="img" aria-label="Contract status breakdown">
        <circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${cssVar('--chart-grid', '#E7E5E4')}" stroke-width="14" opacity="0.4" />
        ${arcs}
        <text x="${cx}" y="${cy - 2}" text-anchor="middle" font-size="22" font-weight="600" style="font-family:var(--font-display)" fill="currentColor" class="text-ink">${total}</text>
        <text x="${cx}" y="${cy + 15}" text-anchor="middle" font-size="10" fill="${cssVar('--chart-text', '#78716C')}">Total</text>
      </svg>
      <div class="space-y-0.5 max-h-44 overflow-y-auto">${legend}</div>
    </div>`;

  container.querySelectorAll('[data-idx]').forEach((el) => {
    const slice = slices[Number(el.dataset.idx)];
    el.addEventListener('click', () => onClickSlice?.(slice));
  });
}

// Rounded stacked/horizontal bars with direct value labels
export function renderHorizontalBars(container, rows, formatVal, onClickRow) {
  if (!container) return;
  if (!rows || rows.length === 0) {
    container.innerHTML = '<div class="h-36 flex items-center justify-center text-xs text-muted">No valuation data</div>';
    return;
  }

  const max = Math.max(1, ...rows.map((r) => r.value));
  const palette = [
    cssVar('--chart-1', '#0F766E'),
    cssVar('--chart-2', '#D97706'),
    cssVar('--chart-3', '#14B8A6'),
    cssVar('--chart-4', '#0284C7'),
    cssVar('--chart-5', '#57534E')
  ];

  container.innerHTML = `<div class="space-y-2.5 py-1">
    ${rows
      .slice(0, 5)
      .map((r, i) => {
        const pct = Math.max(4, Math.round((r.value / max) * 100));
        const color = palette[i % palette.length];
        return `<button type="button" data-idx="${i}" class="w-full text-left group cursor-pointer">
          <div class="flex items-center justify-between text-xs mb-1">
            <span class="font-medium text-ink group-hover:text-brand-600 dark:group-hover:text-brand-400 truncate">${escapeHtml(r.label)}</span>
            <span class="font-semibold tabular-nums text-ink">${escapeHtml(formatVal(r.value))}</span>
          </div>
          <div class="h-2 w-full rounded-sm bg-surface-muted overflow-hidden">
            <div class="h-full rounded-sm ledger-grow" style="width:${pct}%;background:${color};animation-delay:${i * 45}ms"></div>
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
