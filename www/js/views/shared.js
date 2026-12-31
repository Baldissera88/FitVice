// Pieces several screens draw the same way.

import { h, num, dialog } from '../ui.js';
import { exerciseById, usesWeight, plausible, EFFORT } from '../program.js';

export const exLink = (exId, cls = 'ex-link') => h('a', { class: cls, href: `#exercise/${exId}` }, exerciseById(exId).name);

/** "60 kg × 8", "12" or "45 s", for one logged set. */
export function setText(set, ex = exerciseById(set.exId)) {
  if (usesWeight(ex)) return `${num(set.kg || 0, 2)} × ${set.reps}${ex.timed ? ' s' : ''}`;
  return `${set.reps}${ex.timed ? ' s' : ''}`;
}

export const effortText = (effort) => EFFORT[effort] || null;

/** A number field with − and + buttons. `onChange` gets null for empty or unreadable text. */
export function numberBox(value, { step, label, onChange, onBad }) {
  const input = h('input', {
    type: 'text', inputmode: 'decimal', 'aria-label': label, autocomplete: 'off', value: value != null ? num(value, 2) : '', placeholder: '–',
    onchange: () => {
      const text = input.value.trim();
      const n = Number(text.replace(',', '.'));
      if (text && !Number.isFinite(n)) {
        input.value = '';
        onBad?.();
      }
      onChange(text && Number.isFinite(n) ? Math.max(0, n) : null, input);
    },
    onfocus: () => input.select(),
  });
  const bump = (dir) => {
    const current = Number(input.value.trim().replace(',', '.')) || 0;
    const next = Math.max(0, Math.round((current + dir * step) * 100) / 100);
    input.value = num(next, 2);
    onChange(next, input, { stepped: true });
  };
  return h('div', { class: 'numbox' },
    h('button', { type: 'button', class: 'step', 'aria-label': `${label}: mindre`, onclick: () => bump(-1) }, '−'),
    input,
    h('button', { type: 'button', class: 'step', 'aria-label': `${label}: mere`, onclick: () => bump(1) }, '+'),
  );
}

/**
 * Asks before an implausible number is stored. Resolves with the value to save,
 * or undefined to keep the old one.
 */
export async function confirmValue(exId, field, value, sessions, extra = []) {
  if (value === null) return value;
  const check = plausible(exId, field === 'kg' ? value : null, field === 'reps' ? value : null, sessions, extra);
  if (check.ok) return value;
  const unit = field === 'kg' ? ' kg' : '';
  const actions = [
    check.suggestion ? { label: `Ret til ${num(check.suggestion, 2)} kg`, value: 'fix', kind: 'primary' } : null,
    { label: `Gem ${num(value, 2)}${unit}`, value: 'keep' },
    { label: 'Annuller', value: null },
  ].filter(Boolean);
  const answer = await dialog({
    title: check.suggestion ? `Mente du ${num(check.suggestion, 2)} kg?` : 'Er det rigtigt?',
    text: check.message, actions,
  });
  if (answer === 'fix') return check.suggestion;
  return answer === 'keep' ? value : undefined;
}

/** Pick one exercise from a list; resolves with its id or null. */
export const pickExercise = (title, options) => dialog({
  title,
  body: (close) => h('div', { class: 'stack scroll' }, options.map((e) => h('button', { type: 'button', class: 'btn left', onclick: () => close(e.id) }, e.name))),
  actions: [{ label: 'Annuller', value: null }],
});
