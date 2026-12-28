// Capture, downscale and before/after comparison.

import { h } from './ui.js';

const MAX_SIDE = 1280;
const QUALITY = 0.82;

async function decode(file) {
  try {
    return await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    // Older WebViews: an <img> applies EXIF orientation when drawn.
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      return img;
    } finally {
      URL.revokeObjectURL(url);
    }
  }
}

/** Returns a JPEG blob with the long side at most 1280 px. */
export async function downscale(file) {
  const image = await decode(file);
  const scale = Math.min(1, MAX_SIDE / Math.max(image.width, image.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(image.width * scale);
  canvas.height = Math.round(image.height * scale);
  const g = canvas.getContext('2d');
  g.fillStyle = '#fff';
  g.fillRect(0, 0, canvas.width, canvas.height);
  g.drawImage(image, 0, 0, canvas.width, canvas.height);
  image.close?.();
  return new Promise((resolve, reject) => canvas.toBlob(
    (blob) => (blob ? resolve(blob) : reject(new Error('encode'))), 'image/jpeg', QUALITY,
  ));
}

/** Before/after slider. Drag anywhere, or use the arrow keys. */
export function compareSlider(beforeUrl, afterUrl, beforeLabel, afterLabel) {
  const after = h('img', { src: afterUrl, alt: `Efter, ${afterLabel}`, draggable: 'false' });
  const before = h('img', { class: 'clip', src: beforeUrl, alt: `Før, ${beforeLabel}`, draggable: 'false' });
  const handle = h('div', {
    class: 'handle', role: 'slider', tabindex: '0', 'aria-label': 'Skillelinje mellem før og efter',
    'aria-valuemin': 0, 'aria-valuemax': 100,
  });
  const box = h('div', { class: 'compare' }, after, before,
    h('span', { class: 'tag left' }, beforeLabel), h('span', { class: 'tag right' }, afterLabel), handle);
  let value = 50;
  const set = (v) => {
    value = Math.min(100, Math.max(0, v));
    before.style.clipPath = `inset(0 ${100 - value}% 0 0)`;
    handle.style.left = `${value}%`;
    handle.setAttribute('aria-valuenow', Math.round(value));
  };
  const fromPointer = (e) => {
    const rect = box.getBoundingClientRect();
    set(((e.clientX - rect.left) / rect.width) * 100);
  };
  box.addEventListener('pointerdown', (e) => { box.setPointerCapture(e.pointerId); fromPointer(e); });
  box.addEventListener('pointermove', (e) => { if (box.hasPointerCapture(e.pointerId)) fromPointer(e); });
  handle.addEventListener('keydown', (e) => {
    const move = { ArrowLeft: -5, ArrowRight: 5, Home: -100, End: 100 }[e.key];
    if (move === undefined) return;
    e.preventDefault();
    set(value + move);
  });
  set(50);
  return box;
}
