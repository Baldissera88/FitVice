// Small DOM helpers. All text goes through text nodes, never innerHTML.

const SVG_NS = 'http://www.w3.org/2000/svg';
const SVG_TAGS = new Set(['svg', 'path', 'line', 'circle', 'rect', 'polyline', 'text', 'g']);

export function h(tag, attrs, ...children) {
  const svg = SVG_TAGS.has(tag);
  const node = svg ? document.createElementNS(SVG_NS, tag) : document.createElement(tag);
  for (const [key, value] of Object.entries(attrs || {})) {
    if (value === null || value === undefined || value === false) continue;
    if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
    else if (key === 'class') node.setAttribute('class', value);
    else if (!svg && (key === 'value' || key === 'checked')) node[key] = value;
    else node.setAttribute(key, value === true ? '' : value);
  }
  // `value` on <select> only sticks once the options exist.
  node.append(...children.flat(Infinity).filter((c) => c !== null && c !== undefined && c !== false));
  if (tag === 'select' && attrs?.value !== undefined) node.value = attrs.value;
  return node;
}

export const num = (n, digits = 1) => (Number.isFinite(n) ? String(Math.round(n * 10 ** digits) / 10 ** digits).replace('.', ',') : '–');

/** Accepts both comma and dot as decimal separator. */
export function parseNum(text) {
  const n = Number(String(text).trim().replace(',', '.'));
  return String(text).trim() === '' || !Number.isFinite(n) ? null : n;
}

export function dateText(iso, opts = { day: 'numeric', month: 'short', year: 'numeric' }) {
  const d = iso.length === 10 ? new Date(`${iso}T12:00:00`) : new Date(iso);
  return new Intl.DateTimeFormat('da-DK', opts).format(d);
}

export const uid = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

// ---------- Object URLs ----------

let urls = [];
export function objectUrl(blob) {
  const url = URL.createObjectURL(blob);
  urls.push(url);
  return url;
}
/** Hands over the current URLs; call the result once their images are gone. */
export function detachUrls() {
  const old = urls;
  urls = [];
  return () => old.forEach((u) => URL.revokeObjectURL(u));
}

// ---------- Toast and dialogs ----------

let toastTimer = null;
export function toast(message) {
  const box = document.getElementById('toast');
  box.textContent = message;
  box.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => box.classList.remove('show'), 3200);
}

/**
 * In-page modal. `actions` are {label, value, kind}; resolves with the value,
 * or null when dismissed. `build(close)` may return extra content.
 */
export function dialog({ title, text, body, actions = [{ label: 'OK', value: true, kind: 'primary' }], onOpen }) {
  return new Promise((resolve) => {
    let result = null;
    const node = h('dialog', { class: 'dialog', 'aria-label': title });
    const close = (value) => { result = value; node.close(); };
    node.append(
      h('h2', {}, title),
      text ? h('p', {}, text) : '',
      typeof body === 'function' ? body(close) : body || '',
      h('div', { class: 'dialog-actions' }, actions.map((a) => h('button', {
        type: 'button', class: `btn ${a.kind || ''}`, onclick: () => close(a.value),
      }, a.label))),
    );
    node.addEventListener('close', () => { node.remove(); resolve(result); });
    document.body.append(node);
    node.showModal();
    onOpen?.(node);
  });
}

export const confirmDialog = (title, text, yes = 'Ja', kind = 'primary') => dialog({
  title, text, actions: [{ label: yes, value: true, kind }, { label: 'Annuller', value: false }],
});

// ---------- Charts ----------

const niceStep = (range) => {
  const raw = range / 3;
  const mag = 10 ** Math.floor(Math.log10(raw));
  return [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) || mag * 10;
};

/**
 * Line chart. `series`: [{points:[{date, kg}], cls, dots, line}], `target`: number|null.
 */
export function lineChart({ series, target = null, label, unit = 'kg' }) {
  const all = series.flatMap((s) => s.points);
  const W = 340;
  const H = 190;
  const pad = { l: 40, r: 10, t: 18, b: 24 };
  const values = all.map((p) => p.kg).concat(target ?? []);
  let min = Math.min(...values);
  let max = Math.max(...values);
  if (max - min < 2) { min -= 1; max += 1; }
  const step = niceStep(max - min);
  min = Math.floor(min / step) * step;
  max = Math.ceil(max / step) * step;
  const times = all.map((p) => new Date(`${p.date}T12:00:00`).getTime());
  const t0 = Math.min(...times);
  const t1 = Math.max(...times);
  const x = (date) => (t1 === t0 ? (pad.l + W - pad.r) / 2
    : pad.l + ((new Date(`${date}T12:00:00`).getTime() - t0) / (t1 - t0)) * (W - pad.l - pad.r));
  const y = (v) => pad.t + (1 - (v - min) / (max - min)) * (H - pad.t - pad.b);

  const grid = [];
  for (let v = min; v <= max + step / 1000; v += step) {
    grid.push(
      h('line', { class: 'grid', x1: pad.l, x2: W - pad.r, y1: y(v), y2: y(v) }),
      h('text', { class: 'axis', x: pad.l - 6, y: y(v) + 4, 'text-anchor': 'end' }, num(v)),
    );
  }
  const short = { day: 'numeric', month: 'short' };
  const first = all.find((p) => new Date(`${p.date}T12:00:00`).getTime() === t0);
  const last = all.find((p) => new Date(`${p.date}T12:00:00`).getTime() === t1);

  return h('svg', { class: 'chart', viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': label },
    h('text', { class: 'axis', x: 4, y: 10 }, unit),
    grid,
    h('text', { class: 'axis', x: pad.l, y: H - 6 }, dateText(first.date, short)),
    t1 > t0 ? h('text', { class: 'axis', x: W - pad.r, y: H - 6, 'text-anchor': 'end' }, dateText(last.date, short)) : null,
    target !== null ? [
      h('line', { class: 'target', x1: pad.l, x2: W - pad.r, y1: y(target), y2: y(target) }),
      h('text', { class: 'axis target-label', x: W - pad.r, y: y(target) - 5, 'text-anchor': 'end' }, `Mål ${num(target)}`),
    ] : null,
    series.map((s) => h('g', { class: s.cls },
      s.line !== false && s.points.length > 1
        ? h('polyline', { points: s.points.map((p) => `${x(p.date)},${y(p.kg)}`).join(' ') }) : null,
      s.dots ? s.points.map((p) => h('circle', { cx: x(p.date), cy: y(p.kg), r: 3 })) : null,
    )),
  );
}

export function ring(value, max, label, sub) {
  const R = 52;
  const C = 2 * Math.PI * R;
  const part = max ? Math.min(1, value / max) : 0;
  return h('div', { class: 'ring' },
    h('svg', { viewBox: '0 0 128 128', 'aria-hidden': 'true' },
      h('circle', { class: 'ring-bg', cx: 64, cy: 64, r: R }),
      part > 0 && h('circle', {
        class: `ring-fg${part >= 1 ? ' full' : ''}`, cx: 64, cy: 64, r: R,
        'stroke-dasharray': `${part * C} ${C}`, transform: 'rotate(-90 64 64)',
      }),
    ),
    h('div', { class: 'ring-text' }, h('strong', {}, label), h('span', {}, sub)),
  );
}

export function bar(value, max, cls = '') {
  const fill = h('i');
  fill.style.width = `${max ? Math.min(100, (value / max) * 100) : 0}%`;
  return h('span', { class: `bar ${cls}` }, fill);
}
