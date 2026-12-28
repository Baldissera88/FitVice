// Live session: one exercise at a time, rest timer and summary.

import { h, num, parseNum, toast, dialog, confirmDialog, uid, dateText } from '../ui.js';
import {
  resolveExercise, alternatives, gearForPlace, exerciseById, nextTarget, applyResult, repRange,
  usesWeight, loadType, PLACES,
} from '../program.js';
import { bestE1rm } from '../nutrition.js';
import { activeSession, finished } from '../context.js';

function prefill(ctx, entry, i) {
  const target = nextTarget(entry.exId, ctx.state.exState, entry);
  return Array.from({ length: entry.sets }, () => ({ i, exId: entry.exId, kg: target.kg, reps: target.reps, rpe: null, done: false }));
}

export async function startSession(ctx, day, place) {
  const { state } = ctx;
  if (activeSession(state)) { ctx.go('session'); return; }
  const gear = gearForPlace(state.profile, place);
  const used = [];
  const plan = day.items.map((item, itemIndex) => {
    const preferred = item.swaps?.[place] || item.exId;
    const ex = resolveExercise(item.slot, gear, state.exState, { preferred, exclude: used });
    used.push(ex.id);
    return { slot: item.slot, exId: ex.id, sets: item.sets, repMin: item.repMin, repMax: item.repMax, restSec: item.restSec, itemIndex };
  });
  const session = {
    id: uid(), dayId: day.id, dayName: day.name, startedAt: new Date().toISOString(), finishedAt: null, place,
    plan, sets: [], cursor: 0, restUntil: null,
    runPlan: day.run || null, run: day.run ? { km: null, minutes: null } : null,
  };
  session.sets = plan.flatMap((entry, i) => prefill(ctx, entry, i));
  state.sessions.push(session);
  await ctx.save();
  ctx.go('session');
}

// ---------- Rest timer ----------

let timerHandle = null;

export function stopTimer() {
  clearInterval(timerHandle);
  timerHandle = null;
  document.getElementById('rest').hidden = true;
}

export function showTimer(ctx) {
  stopTimer();
  const session = activeSession(ctx.state);
  if (!session?.restUntil || session.restUntil <= Date.now()) return;
  const box = document.getElementById('rest');
  const time = h('strong', { class: 'numbers' });
  const shift = (seconds) => { session.restUntil += seconds * 1000; ctx.save(); tick(); };
  box.replaceChildren(
    h('span', {}, 'Pause'), time,
    h('button', { type: 'button', class: 'btn small', onclick: () => shift(30) }, '+30 s'),
    h('button', { type: 'button', class: 'btn small', onclick: () => { session.restUntil = null; ctx.save(); stopTimer(); } }, 'Spring over'),
  );
  function tick() {
    const left = Math.ceil((session.restUntil - Date.now()) / 1000);
    if (left <= 0) {
      navigator.vibrate?.([200, 100, 200]);
      session.restUntil = null;
      ctx.save();
      stopTimer();
      toast('Pausen er slut. Næste sæt!');
      return;
    }
    time.textContent = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
  }
  box.hidden = false;
  tick();
  timerHandle = setInterval(tick, 250);
}

// ---------- Screen ----------

function lastTime(state, exId) {
  for (const s of finished(state).slice().sort((a, b) => b.startedAt.localeCompare(a.startedAt))) {
    const sets = s.sets.filter((x) => x.exId === exId && x.done);
    if (sets.length) {
      const ex = exerciseById(exId);
      const text = sets.map((x) => (usesWeight(ex) ? `${num(x.kg)}×${x.reps}` : `${x.reps}`)).join(', ');
      return `Sidst (${dateText(s.startedAt, { day: 'numeric', month: 'short' })}): ${text}${ex.timed ? ' s' : ''}`;
    }
  }
  return 'Første gang med denne øvelse';
}

function numberBox(value, { step, label, onChange }) {
  const input = h('input', {
    type: 'text', inputmode: 'decimal', 'aria-label': label, autocomplete: 'off', value: value != null ? num(value, 2) : '', placeholder: '–',
    onchange: () => {
      const n = parseNum(input.value);
      onChange(n === null ? null : Math.max(0, n));
    },
    onfocus: () => input.select(),
  });
  const bump = (dir) => {
    const next = Math.max(0, (parseNum(input.value) || 0) + dir * step);
    input.value = num(next, 2);
    onChange(next);
  };
  return h('div', { class: 'numbox' },
    h('button', { type: 'button', class: 'step', 'aria-label': `${label}: mindre`, onclick: () => bump(-1) }, '−'),
    input,
    h('button', { type: 'button', class: 'step', 'aria-label': `${label}: mere`, onclick: () => bump(1) }, '+'),
  );
}

const STEP = { barbell: 2.5, machine: 2.5, dumbbell: 1, kettlebell: 4 };

function setRows(ctx, session, index) {
  const entry = session.plan[index];
  const ex = exerciseById(entry.exId);
  const weighted = usesWeight(ex);
  const sets = session.sets.filter((s) => s.i === index);
  const repLabel = ex.timed ? 'Sek.' : 'Reps';

  return h('div', { class: `sets${weighted ? '' : ' no-kg'}` },
    h('div', { class: 'set head', 'aria-hidden': 'true' }, h('span', {}, 'Sæt'), weighted ? h('span', {}, 'Kg') : null, h('span', {}, repLabel), h('span', {}, 'Klar')),
    sets.map((set, n) => h('div', { class: `set${set.done ? ' done' : ''}` },
      h('span', { class: 'numbers' }, String(n + 1)),
      weighted ? numberBox(set.kg, {
        step: STEP[loadType(ex)], label: `Sæt ${n + 1} kg`,
        onChange: (v) => {
          const old = set.kg;
          set.kg = v;
          // Carry the new weight to later sets that still had the old one.
          sets.slice(n + 1).forEach((later, k) => {
            if (!later.done && (later.kg === old || later.kg === null)) {
              later.kg = v;
              const box = document.querySelector(`input[aria-label="Sæt ${n + k + 2} kg"]`);
              if (box) box.value = v === null ? '' : num(v, 2);
            }
          });
          ctx.save();
        },
      }) : null,
      numberBox(set.reps, {
        step: ex.timed ? 5 : 1, label: `Sæt ${n + 1} ${repLabel.toLowerCase()}`,
        onChange: (v) => { set.reps = v === null ? null : Math.round(v); ctx.save(); },
      }),
      h('button', {
        type: 'button', class: 'tick', 'aria-pressed': String(set.done), 'aria-label': `Sæt ${n + 1} gennemført`,
        onclick: async () => {
          if (!set.done && (!set.reps || (weighted && set.kg === null))) {
            toast(weighted && set.kg === null ? 'Skriv vægten først.' : 'Skriv antallet først.');
            return;
          }
          set.done = !set.done;
          if (set.done) session.restUntil = Date.now() + entry.restSec * 1000;
          await ctx.save();
          await ctx.render();
          if (set.done) showTimer(ctx);
        },
      }, h('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' }, h('path', { d: 'M5 13l4 4L19 7' }))),
    )),
  );
}

async function swap(ctx, session, index) {
  const entry = session.plan[index];
  const gear = gearForPlace(ctx.state.profile, session.place);
  const taken = session.plan.map((p) => p.exId);
  const options = alternatives(entry.slot, gear, entry.exId).filter((e) => !taken.includes(e.id));
  if (!options.length) { toast('Der er ingen andre øvelser til dette sted.'); return; }
  const picked = await dialog({
    title: 'Byt øvelse',
    body: (close) => h('div', { class: 'stack scroll' }, options.map((e) => h('button', { type: 'button', class: 'btn left', onclick: () => close(e.id) }, e.name))),
    actions: [{ label: 'Annuller', value: null }],
  });
  if (!picked) return;
  const done = session.sets.filter((s) => s.i === index && s.done);
  entry.exId = picked;
  entry.skipped = false;
  // Keep what was already done with the old exercise.
  const fresh = prefill(ctx, entry, index).slice(done.length);
  session.sets = session.sets.filter((s) => s.i !== index).concat(done, fresh).sort((a, b) => a.i - b.i);
  // Remember the choice for this place.
  const item = ctx.state.program.days.find((d) => d.id === session.dayId)?.items[entry.itemIndex];
  if (item && item.slot.muscle === entry.slot.muscle) item.swaps = { ...item.swaps, [session.place]: picked };
  await ctx.save();
  ctx.render();
}

function exercisePage(ctx, session, index, move) {
  const entry = session.plan[index];
  const ex = exerciseById(entry.exId);
  const { repMin, repMax } = repRange(entry, ex);
  const target = nextTarget(entry.exId, ctx.state.exState, entry);
  return h('div', {},
    h('h1', { class: 'ex-name' }, ex.name),
    h('p', { class: 'muted' }, `${entry.sets} × ${repMin}–${repMax}${ex.timed ? ' sekunder' : ''} · pause ${entry.restSec} s`),
    h('p', { class: `target-text ${target.kind}` }, target.text),
    h('p', { class: 'cue' }, ex.cue),
    h('p', { class: 'muted small' }, lastTime(ctx.state, entry.exId)),
    entry.skipped ? h('p', { class: 'note' }, 'Øvelsen er sprunget over.') : null,
    setRows(ctx, session, index),
    h('div', { class: 'row wrap' },
      h('button', { type: 'button', class: 'btn', onclick: () => swap(ctx, session, index) }, 'Byt øvelse'),
      h('button', {
        type: 'button', class: 'btn',
        onclick: async () => {
          const last = session.sets.filter((s) => s.i === index).at(-1);
          const at = session.sets.lastIndexOf(last);
          session.sets.splice(at + 1, 0, { ...last, exId: entry.exId, done: false });
          await ctx.save();
          ctx.render();
        },
      }, 'Tilføj sæt'),
      h('button', {
        type: 'button', class: 'btn',
        onclick: async () => { entry.skipped = true; move(1); },
      }, 'Spring øvelse over'),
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
  );
}

function summarise(state, session, before) {
  const done = session.sets.filter((s) => s.done);
  const volume = done.reduce((sum, s) => sum + (usesWeight(exerciseById(s.exId)) ? (s.kg || 0) * s.reps : 0), 0);
  const previous = finished(state).filter((s) => s.id !== session.id);
  const bests = [];
  const ups = [];
  for (const exId of new Set(done.map((s) => s.exId))) {
    const ex = exerciseById(exId);
    const score = (sets) => {
      const own = sets.filter((s) => s.exId === exId && s.done);
      return usesWeight(ex) ? bestE1rm(own) : Math.max(0, ...own.map((s) => s.reps));
    };
    const old = Math.max(0, ...previous.map((s) => score(s.sets)));
    if (old > 0 && score(done) > old + 0.01) bests.push(ex.name);
    const entry = session.plan.find((p) => p.exId === exId);
    if (entry && state.exState[exId] !== before[exId]) {
      const next = nextTarget(exId, state.exState, entry);
      if (['up', 'harder', 'deload'].includes(next.kind)) ups.push(`${ex.name}: ${next.text}`);
    }
  }
  return { sets: done.length, volume, bests, ups };
}

async function finish(ctx, session) {
  const { state } = ctx;
  const done = session.sets.filter((s) => s.done);
  const ran = session.run && (session.run.km > 0 || session.run.minutes > 0);
  if (!done.length && !ran) {
    if (await confirmDialog('Intet logget', 'Vil du kassere træningen? Rækkefølgen ændres ikke.', 'Kassér', 'danger')) await discard(ctx, session);
    return;
  }
  const open = session.sets.filter((s) => !s.done && !session.plan[s.i].skipped).length;
  if (open && !(await confirmDialog('Afslut træning?', `${open} sæt er ikke krydset af.`, 'Afslut'))) return;

  const before = state.exState;
  session.plan.forEach((entry, i) => {
    const own = done.filter((s) => s.i === i);
    for (const exId of new Set(own.map((s) => s.exId))) {
      state.exState = applyResult(state.exState, exId, own.filter((s) => s.exId === exId), entry);
    }
  });
  session.sets = done;
  session.run = ran ? session.run : null;
  session.restUntil = null;
  session.finishedAt = new Date().toISOString();
  const index = state.program.days.findIndex((d) => d.id === session.dayId);
  if (index >= 0) state.program.nextIndex = (index + 1) % state.program.days.length;
  const summary = summarise(state, session, before);
  await ctx.save();
  stopTimer();
  ctx.summary = { ...summary, name: session.dayName, run: session.run };
  ctx.render();
}

async function discard(ctx, session) {
  ctx.state.sessions = ctx.state.sessions.filter((s) => s.id !== session.id);
  await ctx.save();
  stopTimer();
  ctx.go('today');
}

function summaryPage(ctx) {
  const s = ctx.summary;
  const stat = (value, label) => h('div', { class: 'stat' }, h('strong', {}, value), h('span', {}, label));
  return h('div', {},
    h('p', { class: 'eyebrow' }, s.name),
    h('h1', {}, 'Godt arbejde'),
    h('div', { class: 'stats' },
      stat(String(s.sets), 'sæt'),
      stat(Math.round(s.volume).toLocaleString('da-DK'), 'kg løftet'),
      s.run ? stat(s.run.km ? num(s.run.km, 2) : num(s.run.minutes), s.run.km ? 'km løb' : 'min løb') : null,
    ),
    s.bests.length ? h('section', { class: 'card' }, h('h3', {}, 'Ny bedste'), h('ul', {}, s.bests.map((b) => h('li', {}, b)))) : null,
    h('section', { class: 'card' }, h('h3', {}, 'Næste gang'),
      s.ups.length ? h('ul', {}, s.ups.map((u) => h('li', {}, u))) : h('p', {}, 'Samme vægte. Gå efter en gentagelse mere, hvor du kan.')),
    h('button', { type: 'button', class: 'btn primary big', onclick: () => { ctx.summary = null; ctx.go('today'); } }, 'Færdig'),
  );
}

export function session(ctx) {
  if (ctx.summary) return summaryPage(ctx);
  const current = activeSession(ctx.state);
  if (!current) {
    return h('section', { class: 'card' }, h('p', {}, 'Der er ingen træning i gang.'), h('a', { class: 'btn primary', href: '#today' }, 'Gå til I dag'));
  }
  const pages = current.plan.length + (current.run ? 1 : 0);
  const index = Math.min(current.cursor, pages - 1);
  const move = async (dir) => {
    current.cursor = Math.min(pages - 1, Math.max(0, index + dir));
    await ctx.save();
    await ctx.render();
    window.scrollTo(0, 0);
  };
  const last = index === pages - 1;
  return h('div', { class: 'session' },
    h('div', { class: 'row between' },
      h('p', { class: 'eyebrow' }, `${current.dayName} · ${PLACES[current.place]}`),
      h('span', { class: 'numbers muted' }, `${index + 1} af ${pages}`),
    ),
    h('div', { class: 'segments-progress', 'aria-hidden': 'true' }, Array.from({ length: pages }, (_, i) => {
      const own = current.sets.filter((s) => s.i === i);
      return h('i', { class: `${own.length && own.every((s) => s.done) ? 'done' : ''}${i === index ? ' here' : ''}` });
    })),
    index < current.plan.length ? exercisePage(ctx, current, index, move) : runPage(ctx, current),
    h('div', { class: 'row nav' },
      h('button', { type: 'button', class: 'btn', disabled: index === 0, onclick: () => move(-1) }, 'Forrige'),
      last
        ? h('button', { type: 'button', class: 'btn primary grow', onclick: () => finish(ctx, current) }, 'Afslut træning')
        : h('button', { type: 'button', class: 'btn primary grow', onclick: () => move(1) }, 'Næste øvelse'),
    ),
    h('div', { class: 'row between' },
      last ? h('span') : h('button', { type: 'button', class: 'btn quiet', onclick: () => finish(ctx, current) }, 'Afslut træning'),
      h('button', {
        type: 'button', class: 'btn quiet danger-text',
        onclick: async () => {
          if (await confirmDialog('Kassér træning?', 'Det loggede i dette pas slettes.', 'Kassér', 'danger')) await discard(ctx, current);
        },
      }, 'Kassér'),
    ),
  );
}
