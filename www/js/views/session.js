// Live session: one exercise per screen, with a dock for the next action.

import { h, num, parseNum, toast, dialog, confirmDialog, dateText } from '../ui.js';
import {
  alternatives, gearForPlace, exerciseById, repRange, usesWeight, loadType, PLACES, EFFORT,
  plates, warmupRamp, records, beatsRecord, isWork, primaryPlace,
} from '../program.js';
import { swapItem } from '../edits.js';
import { activeSession, finished } from '../context.js';
import { keepAwake, primeSound } from '../native.js';
import { showTimer, startRest, clearRest } from './rest.js';
import { exLink, setText, numberBox, confirmValue, pickExercise } from './shared.js';
import { prefill, targetFor, finish, discard, summaryPage } from './session-flow.js';

const EFFORT_WAIT_MS = 4000;
// Which exercise is waiting for its effort tap. The session remembers it across a reload.
let asking = null;
let cueOpen = null;

function stopAsking() {
  if (asking) {
    clearTimeout(asking.timer);
    delete asking.session.asking;
  }
  asking = null;
}

/** Any sign that the user is busy stops the auto-advance; the question itself stays. */
function holdEffort() {
  if (!asking) return;
  clearTimeout(asking.timer);
  asking.timer = null;
}
if (typeof document !== 'undefined') {
  for (const type of ['pointerdown', 'focusin', 'input', 'keydown']) document.addEventListener(type, holdEffort, true);
}

const own = (session, index) => session.sets.filter((s) => s.i === index);
const STEP = { barbell: 2.5, machine: 2.5, dumbbell: 2, kettlebell: 4 };

function stepFor(state, ex) {
  return state.exPrefs[ex.id]?.step || (loadType(ex) === 'dumbbell' ? state.settings.dumbbellStep : STEP[loadType(ex)]);
}

/** Work sets of the last finished session with this exercise. */
function previousSets(state, exId) {
  for (const s of finished(state).slice().sort((a, b) => b.startedAt.localeCompare(a.startedAt))) {
    const sets = s.sets.filter((x) => x.exId === exId && x.done);
    if (sets.length) return { date: s.startedAt, work: sets.filter(isWork) };
  }
  return null;
}

// ---------- Actions ----------

async function goTo(ctx, session, page) {
  stopAsking();
  session.cursor = page;
  await ctx.save();
  await ctx.render();
  window.scrollTo(0, 0);
}

async function answerEffort(ctx, session, index, effort) {
  const entry = session.plan[index];
  if (effort) entry.effort = effort;
  // The timeout never pulls the screen away from under an open dialog.
  if (!effort && document.querySelector('dialog[open]')) return;
  stopAsking();
  await ctx.save();
  const last = session.plan.length + (session.run ? 1 : 0) - 1;
  if (ctx.route() !== 'session' || session.cursor !== index) return;
  if (index < last) await goTo(ctx, session, index + 1);
  else ctx.render();
}

async function tickSet(ctx, session, index, set) {
  const entry = session.plan[index];
  const ex = exerciseById(entry.exId);
  if (set.done) {
    set.done = false;
    stopAsking();
    clearRest(ctx, session);
    ctx.render();
    return;
  }
  const weighted = usesWeight(ex);
  if (!set.reps || (weighted && set.kg === null)) {
    toast(weighted && set.kg === null ? 'Skriv vægten først.' : 'Skriv antallet først.');
    return;
  }
  primeSound();
  if (weighted) {
    const kg = await confirmValue(entry.exId, 'kg', set.kg, ctx.state.sessions, confirmedSets(session));
    if (kg === undefined) return;
    set.kg = kg;
    remember(session, entry.exId, kg);
  }
  set.done = true;
  if (set.type !== 'warmup') startRest(ctx, session, entry.restSec);
  const work = own(session, index).filter(isWork);
  const ask = set.type !== 'warmup' && work.every((s) => s.done);
  if (ask) {
    stopAsking();
    session.asking = index;
    asking = { id: session.id, session, index, timer: null };
  }
  const question = asking;
  await ctx.save();
  await ctx.render();
  showTimer(ctx);
  // Armed after rendering, so restoring focus does not count as the user doing something.
  if (ask && asking === question) question.timer = setTimeout(() => answerEffort(ctx, session, index, null), EFFORT_WAIT_MS);
}

// Weights already confirmed today are not questioned again.
const confirmedSets = (session) => [
  ...session.sets.filter((s) => s.done),
  ...Object.entries(session.confirmed || {}).map(([exId, kg]) => ({ exId, kg, reps: 1, done: true })),
];
const remember = (session, exId, kg) => {
  session.confirmed = { ...session.confirmed, [exId]: Math.max(kg, session.confirmed?.[exId] || 0) };
};

async function setMenu(ctx, session, index, set) {
  const choice = await dialog({
    title: set.type === 'warmup' ? 'Opvarmningssæt' : 'Sæt',
    actions: [
      { label: set.type === 'warmup' ? 'Gør til arbejdssæt' : 'Markér som opvarmning', value: 'type' },
      set.done ? { label: 'Fortryd afkrydsning', value: 'undo' } : null,
      { label: 'Fjern sæt', value: 'remove', kind: 'danger' },
      { label: 'Annuller', value: null },
    ].filter(Boolean),
  });
  if (!choice) return;
  if (choice === 'type') set.type = set.type === 'warmup' ? 'work' : 'warmup';
  if (choice === 'undo') set.done = false;
  if (choice === 'remove') {
    if (own(session, index).length === 1) { toast('Der skal være mindst ét sæt. Spring øvelsen over i stedet.'); return; }
    session.sets.splice(session.sets.indexOf(set), 1);
  }
  stopAsking();
  await ctx.save();
  ctx.render();
}

async function addWarmup(ctx, session, index) {
  const entry = session.plan[index];
  const ex = exerciseById(entry.exId);
  const sets = own(session, index);
  if (sets.some((s) => s.type === 'warmup')) { toast('Opvarmningen er allerede lagt ind.'); return; }
  const kg = sets.find((s) => isWork(s) && s.kg)?.kg;
  if (!kg) { toast('Skriv arbejdsvægten på første sæt, så regner vi opvarmningen ud.'); return; }
  const ramp = warmupRamp(kg, ex, ctx.state.settings);
  if (!ramp.length) { toast('Vægten er så let, at der ikke behøves opvarmningssæt.'); return; }
  const at = session.sets.indexOf(sets[0]);
  session.sets.splice(at, 0, ...ramp.map((r) => ({ i: index, exId: entry.exId, kg: r.kg, reps: r.reps, rpe: null, done: false, type: 'warmup' })));
  await ctx.save();
  ctx.render();
}

async function addSet(ctx, session, index) {
  const sets = own(session, index);
  const last = sets.filter(isWork).at(-1) || sets.at(-1);
  const copy = { ...last, done: false };
  delete copy.type;
  session.sets.splice(session.sets.indexOf(sets.at(-1)) + 1, 0, copy);
  stopAsking();
  await ctx.save();
  ctx.render();
}

/** Puts another exercise in the slot and remembers it for this place. */
async function useExercise(ctx, session, index, exId) {
  const entry = session.plan[index];
  const done = own(session, index).filter((s) => s.done);
  entry.exId = exId;
  entry.skipped = false;
  delete entry.effort;
  // Keep what was already done with the old exercise.
  const fresh = prefill(ctx, session, entry, index).slice(done.filter(isWork).length);
  session.sets = session.sets.filter((s) => s.i !== index).concat(done, fresh).sort((a, b) => a.i - b.i);
  const { state } = ctx;
  if (entry.key) {
    const day = state.program.days.find((d) => d.items.some((i) => i.key === entry.key));
    const item = day?.items.find((i) => i.key === entry.key);
    // Program and Today list the main place, so only a swap made there changes what they name.
    if (item && session.place === primaryPlace(state.profile)) swapItem(state.program, state.custom, day, item, exId, session.place);
    else {
      state.custom.swaps[entry.key] = { ...state.custom.swaps[entry.key], [session.place]: exId };
      if (item) item.swaps = { ...item.swaps, [session.place]: exId };
    }
  }
  stopAsking();
  await ctx.save();
  ctx.render();
}

async function swap(ctx, session, index) {
  const entry = session.plan[index];
  const gear = gearForPlace(ctx.state.profile, session.place);
  const taken = session.plan.map((p) => p.exId);
  const options = alternatives(entry.slot, gear, entry.exId).filter((e) => !taken.includes(e.id));
  if (!options.length) { toast('Der er ingen andre øvelser til dette sted.'); return; }
  const picked = await pickExercise('Byt øvelse', options);
  if (picked) await useExercise(ctx, session, index, picked);
}

async function editNote(ctx, exId) {
  let text = ctx.state.exPrefs[exId]?.note || '';
  const ok = await dialog({
    title: 'Note til øvelsen',
    body: h('input', { type: 'text', name: 'note', maxlength: 120, autocomplete: 'off', 'aria-label': 'Note', value: text, placeholder: 'fx sæde 4, smalt greb', oninput: (e) => { text = e.target.value; } }),
    actions: [{ label: 'Gem note', value: true, kind: 'primary' }, { label: 'Annuller', value: false }],
  });
  if (!ok) return;
  ctx.state.exPrefs[exId] = { ...ctx.state.exPrefs[exId], note: text.trim() };
  await ctx.save();
  ctx.render();
}

async function more(ctx, session, index) {
  const entry = session.plan[index];
  const choice = await dialog({
    title: 'Mere',
    actions: [
      entry ? { label: 'Spring øvelse over', value: 'skip' } : null,
      entry ? { label: 'Note til øvelsen', value: 'note' } : null,
      { label: 'Afslut træning', value: 'finish' },
      { label: 'Kassér', value: 'discard', kind: 'danger' },
      { label: 'Annuller', value: null },
    ].filter(Boolean),
  });
  if (choice === 'skip') {
    entry.skipped = true;
    const last = session.plan.length + (session.run ? 1 : 0) - 1;
    await goTo(ctx, session, Math.min(last, index + 1));
  }
  if (choice === 'note') await editNote(ctx, entry.exId);
  if (choice === 'finish') await finish(ctx, session);
  if (choice === 'discard' && await confirmDialog('Kassér træning?', 'Det loggede i dette pas slettes.', 'Kassér', 'danger')) await discard(ctx, session);
}

// ---------- Screen ----------

function setRows(ctx, session, index) {
  const { state } = ctx;
  const entry = session.plan[index];
  const ex = exerciseById(entry.exId);
  const weighted = usesWeight(ex);
  const sets = own(session, index);
  const repLabel = ex.timed ? 'Sek.' : 'Reps';
  const before = previousSets(state, entry.exId);
  const record = records(finished(state))[entry.exId];
  let work = 0;
  let warm = 0;
  let best = record;

  return h('div', { class: `sets${weighted ? '' : ' no-kg'}` },
    h('div', { class: 'set head', 'aria-hidden': 'true' }, h('span', {}, 'Sæt'), weighted ? h('span', {}, 'Kg') : null, h('span', {}, repLabel), h('span', {}, 'Klar')),
    sets.map((set) => {
      const warmup = set.type === 'warmup';
      const n = warmup ? ++warm : ++work;
      const name = warmup ? `Opvarmning ${n}` : `Sæt ${n}`;
      const old = warmup ? null : before?.work[n - 1];
      const isRecord = beatsRecord(best, ex, set);
      // A later set has to beat this one too.
      if (isRecord) best = records([{ finishedAt: 'x', startedAt: session.startedAt, sets: sets.filter((s) => s.done) }])[entry.exId];
      const box = (field, label, step) => numberBox(set[field], {
        step, label,
        onBad: () => toast('Skriv et tal, fx 60 eller 62,5.'),
        onChange: (raw, input, { stepped } = {}) => {
          const value = field === 'reps' && raw !== null ? Math.round(raw) : raw;
          const save = (v) => {
            const was = set[field];
            set[field] = v;
            if (field === 'kg') {
              // Carry the new weight to later sets that still had the old one.
              sets.slice(sets.indexOf(set) + 1).forEach((later) => {
                if (!later.done && later.type === set.type && !warmup && (later.kg === was || later.kg === null)) later.kg = v;
              });
              for (const row of input.closest('.sets').querySelectorAll('[data-set]')) {
                const target = sets[Number(row.dataset.set)];
                const other = row.querySelector('input[data-field="kg"]');
                if (target !== set && other) other.value = target.kg === null ? '' : num(target.kg, 2);
              }
            }
            if (set.done && (!set.reps || (weighted && set.kg === null))) {
              set.done = false;
              stopAsking();
              ctx.save();
              ctx.render();
              return;
            }
            ctx.save();
            if (set.done) ctx.render();
          };
          // Steppers move in small steps; typed numbers are checked before they are stored.
          const ok = stepped || value === null || confirmValue(entry.exId, field, value, state.sessions, confirmedSets(session));
          if (ok === true) { save(value); return; }
          ok.then((answer) => {
            if (answer === undefined) { input.value = set[field] === null ? '' : num(set[field], 2); return; }
            if (answer !== value) input.value = num(answer, 2);
            if (field === 'kg' && answer !== null) remember(session, entry.exId, answer);
            save(answer);
          });
        },
      });
      const kgBox = weighted ? box('kg', `${name} kg`, stepFor(state, ex)) : null;
      kgBox?.querySelector('input').setAttribute('data-field', 'kg');
      return h('div', { class: `set${set.done ? ' done' : ''}${warmup ? ' warm' : ''}`, 'data-set': String(sets.indexOf(set)) },
        h('button', { type: 'button', class: 'set-no numbers', 'aria-label': `${name}: valg`, onclick: () => setMenu(ctx, session, index, set) },
          warmup ? 'Opv.' : String(n), h('span', { 'aria-hidden': 'true' }, '⋮')),
        kgBox,
        box('reps', `${name} ${repLabel.toLowerCase()}`, ex.timed ? 5 : 1),
        h('button', {
          type: 'button', class: 'tick', 'aria-pressed': String(set.done), 'aria-label': `${name} gennemført`,
          onclick: () => tickSet(ctx, session, index, set),
        }, h('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' }, h('path', { d: 'M5 13l4 4L19 7' }))),
        isRecord ? h('p', { class: 'set-note record', role: 'status' }, `Ny rekord: ${weighted ? `${num(set.kg, 2)} kg × ${set.reps}` : `${set.reps}${ex.timed ? ' s' : ''}`}`)
          : old ? h('p', { class: 'set-note' }, `sidst ${setText(old, ex)}`) : null,
      );
    }),
  );
}

function plateLine(ctx, session, index) {
  const ex = exerciseById(session.plan[index].exId);
  if (loadType(ex) !== 'barbell') return null;
  const sets = own(session, index);
  const kg = (sets.find((s) => !s.done && s.kg) || sets.filter((s) => s.kg).at(-1))?.kg;
  if (!kg) return null;
  const { barKg, plates: plateSet } = ctx.state.settings;
  const load = plates(kg, barKg, plateSet);
  const side = load.perSide.length ? load.perSide.map((p) => num(p, 2)).join(' + ') : 'ingen';
  return h('p', { class: 'plates muted small' },
    `Skiver pr. side ved ${num(kg, 2)} kg: ${side}${load.exact ? '' : ` (nærmeste er ${num(load.total, 2)} kg)`}`);
}

function exercisePage(ctx, session, index) {
  const { state } = ctx;
  const entry = session.plan[index];
  const ex = exerciseById(entry.exId);
  const { repMin, repMax } = repRange(entry, ex);
  const target = targetFor(ctx, session, entry);
  const note = state.exPrefs[entry.exId]?.note;
  const before = previousSets(state, entry.exId);
  const open = cueOpen === entry.exId;
  return h('div', {},
    h('h1', { class: 'ex-name' }, exLink(entry.exId)),
    h('p', { class: `target-text ${target.kind}` }, target.text),
    h('p', { class: 'reason muted small' }, target.reason),
    h('button', {
      type: 'button', class: `cue${open ? ' open' : ''}`, 'aria-expanded': String(open),
      onclick: (e) => {
        cueOpen = cueOpen === entry.exId ? null : entry.exId;
        e.currentTarget.classList.toggle('open', cueOpen !== null);
        e.currentTarget.setAttribute('aria-expanded', String(cueOpen !== null));
      },
    }, ex.cue),
    h('p', { class: 'muted small meta' }, `${entry.sets} × ${repMin}–${repMax}${ex.timed ? ' s' : ''} · pause ${entry.restSec} s · ${before ? `sidst ${dateText(before.date, { day: 'numeric', month: 'short' })}` : 'første gang'}`),
    note ? h('p', { class: 'ex-note small' }, `Note: ${note}`) : null,
    entry.skipped ? h('p', { class: 'note' }, 'Øvelsen er sprunget over.') : null,
    target.promote ? h('button', { type: 'button', class: 'btn promote', onclick: () => useExercise(ctx, session, index, target.harderId) },
      `Gå videre til ${exerciseById(target.harderId).name}`) : null,
    setRows(ctx, session, index),
    plateLine(ctx, session, index),
    h('div', { class: 'row tools' },
      usesWeight(ex) && !ex.timed ? h('button', { type: 'button', class: 'btn small', 'aria-label': 'Tilføj opvarmning', onclick: () => addWarmup(ctx, session, index) }, '+ Opvarmning') : null,
      h('button', { type: 'button', class: 'btn small', 'aria-label': 'Tilføj sæt', onclick: () => addSet(ctx, session, index) }, '+ Sæt'),
      h('button', { type: 'button', class: 'btn small', onclick: () => swap(ctx, session, index) }, 'Byt øvelse'),
      h('button', { type: 'button', class: 'btn small', onclick: () => more(ctx, session, index) }, 'Mere'),
    ),
  );
}

function runPage(ctx, session) {
  const plan = session.runPlan;
  const input = (key, label) => h('label', { class: 'field' }, h('span', { class: 'label' }, label), h('input', {
    type: 'text', inputmode: 'decimal', name: key, autocomplete: 'off', value: session.run[key] != null ? num(session.run[key], 2) : '',
    oninput: (e) => { session.run[key] = parseNum(e.target.value); ctx.save(); },
  }));
  return h('div', {},
    h('h1', { class: 'ex-name' }, plan.walk ? 'Gang eller let løb' : 'Løb'),
    h('p', { class: 'muted' }, `Forslag: ${plan.minutes} minutter i snakketempo${plan.optional ? '. Valgfrit.' : '.'}`),
    input('km', 'Distance i km'),
    input('minutes', 'Tid i minutter'),
    h('button', { type: 'button', class: 'btn', onclick: () => more(ctx, session, session.plan.length) }, 'Mere'),
  );
}

function dock(ctx, session, index, pages) {
  const last = index === pages - 1;
  const entry = session.plan[index];
  // Leftover warm-ups do not keep the button once the work is done.
  const sets = entry && !entry.skipped ? own(session, index) : [];
  const next = sets.some((s) => isWork(s) && !s.done) ? sets.find((s) => !s.done) : null;
  const effort = asking && asking.id === session.id && asking.index === index;
  return h('div', { class: 'dock' },
    effort ? h('div', { class: 'effort', role: 'group', 'aria-label': 'Hvordan føltes øvelsen?' },
      Object.entries(EFFORT).map(([value, label]) => h('button', { type: 'button', class: 'btn', onclick: () => answerEffort(ctx, session, index, value) }, label))) : null,
    h('div', { class: 'dock-row' },
      h('button', { type: 'button', class: 'btn', 'aria-label': 'Forrige', disabled: index === 0, onclick: () => goTo(ctx, session, index - 1) }, '‹'),
      next ? h('button', { type: 'button', class: 'btn primary grow', onclick: () => tickSet(ctx, session, index, next) }, 'Som planlagt') : null,
      last
        ? h('button', { type: 'button', class: `btn${next ? '' : ' primary grow'}`, onclick: () => finish(ctx, session) }, 'Afslut træning')
        : h('button', { type: 'button', class: `btn${next ? '' : ' primary grow'}`, 'aria-label': 'Næste øvelse', onclick: () => goTo(ctx, session, index + 1) }, next ? '›' : 'Næste øvelse'),
    ),
  );
}

export function session(ctx) {
  if (ctx.summary) return summaryPage(ctx);
  const current = activeSession(ctx.state);
  if (!current) {
    stopAsking();
    return h('section', { class: 'card' }, h('p', {}, 'Der er ingen træning i gang.'), h('a', { class: 'btn primary', href: '#today' }, 'Gå til I dag'));
  }
  keepAwake();
  // After a reload the question comes back, without a countdown.
  if (Number.isInteger(current.asking) && asking?.session !== current) {
    asking = { id: current.id, session: current, index: current.asking, timer: null };
  }
  const pages = current.plan.length + (current.run ? 1 : 0);
  const index = Math.max(0, Math.min(current.cursor, pages - 1));
  return h('div', { class: 'session' },
    h('div', { class: 'row between session-head' },
      h('p', { class: 'eyebrow' }, `${current.dayName} · ${PLACES[current.place]}${current.readiness === 'low' ? ' · træt i dag' : ''}`),
      h('span', { class: 'numbers muted counter' }, `${index + 1} af ${pages}`),
    ),
    h('div', { class: 'segments-progress', 'aria-hidden': 'true' }, Array.from({ length: pages }, (_, i) => {
      const sets = own(current, i).filter(isWork);
      return h('i', { class: `${sets.length && sets.every((s) => s.done) ? 'done' : ''}${i === index ? ' here' : ''}` });
    })),
    index < current.plan.length ? exercisePage(ctx, current, index) : runPage(ctx, current),
    dock(ctx, current, index, pages),
  );
}
