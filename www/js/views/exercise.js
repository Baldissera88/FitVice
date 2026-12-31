// Everything about one exercise: cue, records, progress, log, note and step.

import { h, num, parseNum, toast, dateText, lineChart } from '../ui.js';
import { exerciseById, usesWeight, records, workSets, MUSCLE_NAMES, MAX_LEVEL } from '../program.js';
import { bestE1rm, isoDate } from '../nutrition.js';
import { finished } from '../context.js';
import { setText, exLink } from './shared.js';

function recordList(ex, record) {
  if (!record) return h('p', { class: 'muted' }, 'Ingen rekorder endnu.');
  const short = { day: 'numeric', month: 'short', year: 'numeric' };
  const row = (label, value, date) => h('div', { class: 'kv' }, h('dt', {}, label), h('dd', {}, value, h('small', { class: 'muted' }, dateText(date, short))));
  const weighted = usesWeight(ex) && record.heaviest;
  return h('dl', {},
    weighted && !ex.timed && record.e1rm ? row('Bedste anslåede 1RM', `${num(record.e1rm.value)} kg`, record.e1rm.date) : null,
    weighted ? row('Tungeste vægt', `${num(record.heaviest.kg, 2)} kg × ${record.heaviest.reps}`, record.heaviest.date) : null,
    record.mostReps ? row(ex.timed ? 'Længste tid' : 'Flest gentagelser', `${record.mostReps.reps}${ex.timed ? ' s' : ''}${weighted ? ` ved ${num(record.mostReps.kg, 2)} kg` : ''}`, record.mostReps.date) : null,
  );
}

function progress(ex, log) {
  const weighted = usesWeight(ex) && !ex.timed;
  const points = log.map(({ session, sets }) => ({
    date: isoDate(new Date(session.startedAt)),
    kg: weighted ? bestE1rm(sets) : Math.max(...sets.map((s) => s.reps)),
  })).filter((p) => p.kg > 0);
  if (points.length < 2) return h('p', { class: 'muted' }, 'Grafen kommer efter to pas med øvelsen.');
  const title = weighted ? 'Anslået 1RM pr. pas (kg)' : ex.timed ? 'Længste tid pr. pas (sekunder)' : 'Flest gentagelser pr. pas';
  return [
    h('p', { class: 'muted small' }, `${title}, efter dato`),
    lineChart({ series: [{ points, cls: 'series-trend', dots: true }], label: title, unit: weighted ? 'kg' : ex.timed ? 'sek.' : 'reps' }),
  ];
}

function ladder(ex, experience) {
  const harder = ex.harder && exerciseById(ex.harder).level <= (MAX_LEVEL[experience] || 3) ? ex.harder : null;
  if (!harder && !ex.easier) return null;
  const step = (label, id, current) => h('li', { class: current ? 'here' : '' },
    h('span', { class: 'muted' }, label), current ? h('strong', {}, ex.name) : exLink(id));
  return h('section', { class: 'card' },
    h('h3', {}, 'Trappen'),
    h('ul', { class: 'ladder' },
      ex.easier ? step('Lettere', ex.easier) : null,
      step('Nu', ex.id, true),
      harder ? step('Sværere', harder) : null,
    ),
    h('p', { class: 'muted small' }, 'Rammer du toppen af intervallet to pas i træk, foreslår appen næste trin.'),
  );
}

export function exercise(ctx) {
  const ex = exerciseById(location.hash.split('/')[1]);
  if (!ex) return h('section', { class: 'card' }, h('p', {}, 'Øvelsen findes ikke.'), h('a', { class: 'btn', href: '#program' }, 'Til programmet'));
  const { state } = ctx;
  const done = finished(state).slice().sort((a, b) => a.startedAt.localeCompare(b.startedAt));
  const log = done.map((session) => ({ session, sets: workSets(session.sets).filter((s) => s.exId === ex.id) })).filter((x) => x.sets.length);
  const prefs = state.exPrefs[ex.id] || {};
  const save = async (patch) => {
    state.exPrefs[ex.id] = { ...state.exPrefs[ex.id], ...patch };
    await ctx.save();
  };
  return h('div', {},
    h('button', { type: 'button', class: 'btn quiet back', onclick: () => (history.length > 1 ? history.back() : ctx.go('program')) }, '‹ Tilbage'),
    h('p', { class: 'eyebrow' }, MUSCLE_NAMES[ex.muscle]),
    h('h1', {}, ex.name),
    h('p', { class: 'cue open' }, ex.cue),
    h('section', { class: 'card' }, h('h3', {}, 'Rekorder'), recordList(ex, records(done)[ex.id])),
    h('section', { class: 'card' }, h('h3', {}, 'Udvikling'), progress(ex, log)),
    ladder(ex, ctx.state.profile.experience),
    h('section', { class: 'card' },
      h('h3', {}, 'Indstillinger for øvelsen'),
      h('label', { class: 'field' }, h('span', { class: 'label' }, 'Note'), h('input', {
        type: 'text', name: 'note', maxlength: 120, autocomplete: 'off', value: prefs.note || '', placeholder: 'fx sæde 4, smalt greb',
        onchange: async (e) => { await save({ note: e.target.value.trim() }); toast('Noten er gemt.'); },
      })),
      usesWeight(ex) ? h('label', { class: 'field' }, h('span', { class: 'label' }, 'Vægtspring i kg'), h('input', {
        type: 'text', name: 'step', inputmode: 'decimal', autocomplete: 'off', value: prefs.step ? num(prefs.step, 2) : '', placeholder: 'Automatisk',
        onchange: async (e) => {
          const step = parseNum(e.target.value);
          if (e.target.value.trim() && !(step > 0 && step <= 20)) { toast('Skriv et spring mellem 0 og 20 kg.'); e.target.value = ''; return; }
          await save({ step: step || null });
          toast('Gemt.');
        },
      }), h('span', { class: 'hint' }, 'Bruges når vægten sættes op. Tomt felt vælger selv.')) : null,
    ),
    h('section', { class: 'card' },
      h('h3', {}, 'Seneste pas'),
      log.length ? h('ul', { class: 'log' }, log.slice(-10).reverse().map(({ session, sets }) => h('li', {},
        h('span', {}, dateText(session.startedAt, { day: 'numeric', month: 'short' })),
        h('span', { class: 'sets-text' }, sets.map((s) => setText(s, ex)).join(', ')),
      ))) : h('p', { class: 'muted' }, 'Du har ikke logget øvelsen endnu.'),
    ),
  );
}
