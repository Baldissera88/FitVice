// Every finished session, newest first, with editing.

import { h, num, toast, dateText, confirmDialog } from '../ui.js';
import { exerciseById, usesWeight, rebuildExState, workSets, PLACES } from '../program.js';
import { addDays, isoDate, toDate, daysBetween } from '../nutrition.js';
import { finished } from '../context.js';
import { exLink, setText, numberBox, confirmValue } from './shared.js';

const view = { open: null, shown: 20 };

const mondayOf = (date) => addDays(date, -((toDate(date).getDay() + 6) % 7));
const weekNumber = (monday) => {
  const thursday = addDays(monday, 3);
  return Math.floor(daysBetween(`${thursday.slice(0, 4)}-01-01`, thursday) / 7) + 1;
};

/** Saves an edited log and recomputes everything that was learnt from it. */
async function commit(ctx) {
  const { state } = ctx;
  state.exState = rebuildExState(state.sessions, {
    settings: state.settings, prefs: state.exPrefs, experience: state.profile.experience,
  });
  await ctx.save();
  ctx.render();
}

const volumeOf = (session) => workSets(session.sets)
  .reduce((sum, s) => sum + (usesWeight(exerciseById(s.exId)) ? (s.kg || 0) * s.reps : 0), 0);

async function dropSet(ctx, session, set) {
  if (!(await confirmDialog('Slet sæt?', `${exerciseById(set.exId).name}: ${setText(set)}`, 'Slet', 'danger'))) return;
  session.sets = session.sets.filter((s) => s !== set);
  if (!session.sets.length && !session.run) ctx.state.sessions = ctx.state.sessions.filter((s) => s !== session);
  await commit(ctx);
}

function editRow(ctx, session, set, label) {
  const ex = exerciseById(set.exId);
  const box = (field, name, step) => numberBox(set[field], {
    step, label: `${label} ${name}`,
    onBad: () => toast('Skriv et tal, fx 60 eller 62,5.'),
    onChange: async (raw) => {
      const value = field === 'reps' && raw !== null ? Math.round(raw) : raw;
      // Compare with everything else, not with the number being corrected.
      const others = finished(ctx.state).map((s) => ({ ...s, sets: s.sets.filter((x) => x !== set) }));
      const answer = await confirmValue(set.exId, field, value, others);
      if (answer === undefined || answer === null || (field === 'reps' && !answer)) {
        if (answer !== undefined) toast('Slet sættet, hvis det ikke blev udført.');
        ctx.render();
        return;
      }
      set[field] = answer;
      await commit(ctx);
    },
  });
  return h('div', { class: `edit-set${usesWeight(ex) ? '' : ' no-kg'}` },
    usesWeight(ex) ? box('kg', 'kg', 2.5) : null,
    box('reps', ex.timed ? 'sekunder' : 'reps', ex.timed ? 5 : 1),
    h('select', {
      'aria-label': `${label} type`, value: set.type === 'warmup' ? 'warmup' : 'work',
      onchange: async (e) => { set.type = e.target.value; await commit(ctx); },
    }, h('option', { value: 'work' }, 'Arbejde'), h('option', { value: 'warmup' }, 'Opvarm.')),
    h('button', { type: 'button', class: 'btn small quiet danger-text', 'aria-label': `Slet ${label}`, onclick: () => dropSet(ctx, session, set) }, '×'),
  );
}

function detail(ctx, session) {
  const names = [...new Set(session.sets.map((s) => s.exId))];
  return h('div', { class: 'history-detail' },
    names.map((exId) => h('div', { class: 'history-ex' },
      h('h4', {}, exLink(exId)),
      session.sets.filter((s) => s.exId === exId).map((set, n) => editRow(ctx, session, set, `${exerciseById(exId).name} sæt ${n + 1}`)),
    )),
    session.run ? h('p', { class: 'run-note' }, `Løb: ${[session.run.km ? `${num(session.run.km, 2)} km` : null, session.run.minutes ? `${num(session.run.minutes)} min` : null].filter(Boolean).join(' · ')}`) : null,
    h('button', {
      type: 'button', class: 'btn danger',
      onclick: async () => {
        if (!(await confirmDialog('Slet pas?', `${session.dayName} den ${dateText(session.startedAt)} slettes. Vægte og rekorder regnes om.`, 'Slet passet', 'danger'))) return;
        ctx.state.sessions = ctx.state.sessions.filter((s) => s !== session);
        view.open = null;
        await commit(ctx);
      },
    }, 'Slet pas'),
  );
}

function card(ctx, session) {
  const open = view.open === session.id;
  const minutes = Math.round((new Date(session.finishedAt) - new Date(session.startedAt)) / 60000);
  const facts = [
    PLACES[session.place],
    minutes > 0 && minutes < 600 ? `${minutes} min` : null,
    `${workSets(session.sets).length} sæt`,
    `${Math.round(volumeOf(session)).toLocaleString('da-DK')} kg`,
  ].filter(Boolean).join(' · ');
  return h('section', { class: 'card history-card' },
    h('button', {
      type: 'button', class: 'history-head', 'aria-expanded': String(open),
      onclick: () => { view.open = open ? null : session.id; ctx.render(); },
    },
    h('strong', {}, `${dateText(session.startedAt, { weekday: 'short', day: 'numeric', month: 'short' })} · ${session.dayName}`),
    h('span', { class: 'muted small' }, facts)),
    open ? detail(ctx, session) : null,
  );
}

export function history(ctx) {
  const all = finished(ctx.state).slice().sort((a, b) => b.startedAt.localeCompare(a.startedAt));
  const weeks = new Map();
  for (const s of all.slice(0, view.shown)) {
    const monday = mondayOf(isoDate(new Date(s.startedAt)));
    weeks.set(monday, [...(weeks.get(monday) || []), s]);
  }
  return h('div', {},
    h('h1', {}, 'Historik'),
    all.length ? null : h('p', { class: 'empty' }, 'Dine afsluttede pas kommer til at stå her.'),
    [...weeks].map(([monday, list]) => [
      h('h2', { class: 'week-title' }, `Uge ${weekNumber(monday)} · ${dateText(monday, { day: 'numeric', month: 'short' })}`),
      list.map((s) => card(ctx, s)),
    ]),
    all.length > view.shown ? h('button', { type: 'button', class: 'btn big', onclick: () => { view.shown += 20; ctx.render(); } }, 'Vis ældre') : null,
  );
}
