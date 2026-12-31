// The result of a photo analysis, and putting its focus into the program.

import { h, num, dialog, toast } from '../ui.js';
import { buildProgram, weeklySetsPerMuscle, MUSCLE_NAMES } from '../program.js';
import { canApply, CHANGE_VERDICTS, CONFIDENCE } from '../coach.js';
import { rebuild, priorityLines, logChange } from './program.js';

/** Extra weekly sets per focus muscle: the first gets most. */
export const priorityFrom = (analysis) => Object.fromEntries(analysis.focus.map((f, i) => [f.muscle, i === 0 ? 3 : 2]));

/** Shows what would be granted and what pays for it, and applies on a yes. */
async function applyToProgram(ctx, analysis) {
  const { state } = ctx;
  const priority = priorityFrom(analysis);
  const before = weeklySetsPerMuscle(state.program);
  const preview = buildProgram(state.profile, priority, undefined, state.custom);
  const after = weeklySetsPerMuscle(preview);
  const changed = Object.keys(after).filter((m) => after[m] !== before[m]);
  const { lines, paid } = priorityLines(preview);
  const go = await dialog({
    title: 'Brug fokus i programmet?',
    body: h('div', { class: 'scroll preview' },
      h('ul', {}, lines.map((line) => h('li', {}, line))),
      paid ? h('p', { class: 'muted small' }, paid) : null,
      changed.length
        ? h('ul', { class: 'changes' }, changed.map((m) => h('li', {}, h('span', {}, MUSCLE_NAMES[m]), h('span', { class: 'numbers' }, `${before[m]} → ${after[m]} sæt om ugen`))))
        : h('p', {}, 'Antallet af sæt ændrer sig ikke.'),
    ),
    actions: [{ label: 'Opdatér programmet', value: true, kind: 'primary' }, { label: 'Annuller', value: false }],
  });
  if (!go) return;
  logChange(state, `Fokus fra billederne: ${lines.join(', ')}${paid ? `. ${paid}` : ''}`);
  await rebuild(ctx, priority);
  toast('Programmet er opdateret.');
  ctx.go('program');
}

export function analysisView(ctx, a, { apply = true } = {}) {
  const list = (title, items) => (items.length ? [h('h4', {}, title), h('ul', {}, items.map((x) => h('li', {}, x)))] : null);
  const sure = canApply(a);
  const changes = a.changes || [];
  return h('div', { class: 'analysis' },
    h('p', { class: 'lead' }, a.summary),
    h('p', { class: 'muted small confidence' }, `Sikkerhed i vurderingen: ${CONFIDENCE[a.confidence] || CONFIDENCE.medium}`),
    a.photoQuality && !a.photoQuality.ok ? h('div', { class: 'note' }, h('strong', {}, 'Billederne er svære at vurdere'), list('', a.photoQuality.issues)) : null,
    changes.length ? [h('h4', {}, 'Sammenlignet med sidst'), h('ul', { class: 'compare-list' }, changes.map((c) => h('li', {},
      h('div', { class: 'row between' }, h('strong', {}, c.area), h('span', { class: `verdict-tag ${c.verdict}` }, CHANGE_VERDICTS[c.verdict])),
      c.note ? h('p', { class: 'muted small' }, c.note) : null)))] : null,
    a.changeSinceLast ? [h('h4', {}, 'Siden sidst'), h('p', {}, a.changeSinceLast)] : null,
    list('Styrker', a.strengths),
    a.focus.length ? [h('h4', {}, 'Fokusområder'), h('ul', { class: 'focus' }, a.focus.map((f) => h('li', {}, h('strong', {}, MUSCLE_NAMES[f.muscle]), h('span', {}, f.reason))))] : null,
    list('Holdning', a.posture),
    a.bodyFatRange ? [h('h4', {}, 'Fedtprocent (groft visuelt skøn)'), h('p', { class: 'fat numbers' }, `ca. ${num(a.bodyFatRange.low, 0)}–${num(a.bodyFatRange.high, 0)} %`),
      h('p', { class: 'muted small' }, 'Kan nemt ramme flere procentpoint ved siden af. Brug den kun til at følge retningen.')] : null,
    list('Gør det her', a.actions),
    a.focus.length && !sure ? h('p', { class: 'note held' },
      `${a.photoQuality?.ok === false ? 'Billederne var ikke gode nok' : 'Vurderingen er for usikker'} til, at appen selv ændrer programmet. Det er derfor ikke rørt. Tag nye billeder i godt lys, eller brug fokus alligevel${apply ? '' : ' under Billeder'}.`) : null,
    apply && a.focus.length ? h('button', { type: 'button', class: `btn${sure ? ' primary' : ''}`, onclick: () => applyToProgram(ctx, a) },
      sure ? 'Brug i mit program' : 'Brug alligevel') : null,
    h('p', { class: 'muted small' }, 'Det er et visuelt skøn ud fra billeder, ikke lægelig rådgivning.'),
  );
}
