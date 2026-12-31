// Starting, finishing and summing up a session.

import { h, num, uid, confirmDialog } from '../ui.js';
import {
  planSession, nextTarget, applySession, advanceQueue, usesWeight, exerciseById, records, beatsRecord, workSets,
} from '../program.js';
import { activeSession, finished } from '../context.js';
import { keepAwake, allowSleep, primeSound, cancelRestNotice } from '../native.js';
import { stopTimer } from './rest.js';

export function targetFor(ctx, session, entry) {
  const { state } = ctx;
  return nextTarget(entry.exId, state.exState, entry, {
    readiness: session.readiness, settings: state.settings, step: state.exPrefs[entry.exId]?.step,
    experience: state.profile.experience,
  });
}

export function prefill(ctx, session, entry, i) {
  const target = targetFor(ctx, session, entry);
  return Array.from({ length: entry.sets }, () => ({ i, exId: entry.exId, kg: target.kg, reps: target.reps, rpe: null, done: false }));
}

export async function startSession(ctx, day, place, readiness = 'normal') {
  const { state } = ctx;
  if (activeSession(state)) { ctx.go('session'); return; }
  primeSound();
  keepAwake();
  const session = {
    id: uid(), dayId: day.id, dayName: day.name, startedAt: new Date().toISOString(), finishedAt: null, place, readiness,
    plan: planSession(day, state.profile, place, state.exState, readiness), sets: [], cursor: 0, restUntil: null,
    runPlan: day.run || null, run: day.run ? { km: null, minutes: null } : null,
  };
  session.sets = session.plan.flatMap((entry, i) => prefill(ctx, session, entry, i));
  state.sessions.push(session);
  await ctx.save();
  ctx.go('session');
}

export async function discard(ctx, session) {
  ctx.state.sessions = ctx.state.sessions.filter((s) => s.id !== session.id);
  await ctx.save();
  stopTimer();
  cancelRestNotice();
  allowSleep();
  ctx.go('today');
}

function summarise(state, session) {
  const done = workSets(session.sets);
  const volume = done.reduce((sum, s) => sum + (usesWeight(exerciseById(s.exId)) ? (s.kg || 0) * s.reps : 0), 0);
  const past = records(finished(state).filter((s) => s.id !== session.id));
  const bests = [];
  const ups = [];
  for (const exId of new Set(done.map((s) => s.exId))) {
    const ex = exerciseById(exId);
    if (done.some((s) => s.exId === exId && beatsRecord(past[exId], ex, s))) bests.push(ex.name);
    const entry = state.exState[exId];
    if (entry?.reason && (['up', 'harder', 'deload'].includes(entry.kind) || entry.held)) ups.push(`${ex.name}: ${entry.reason}`);
  }
  return { sets: done.length, volume, bests, ups };
}

export async function finish(ctx, session) {
  const { state } = ctx;
  const done = session.sets.filter((s) => s.done);
  const ran = session.run && (session.run.km > 0 || session.run.minutes > 0);
  if (!done.length && !ran) {
    if (await confirmDialog('Intet logget', 'Vil du kassere træningen? Rækkefølgen ændres ikke.', 'Kassér', 'danger')) await discard(ctx, session);
    return;
  }
  const open = session.sets.filter((s) => !s.done && s.type !== 'warmup' && !session.plan[s.i].skipped).length;
  if (open && !(await confirmDialog('Afslut træning?', `${open} sæt er ikke krydset af.`, 'Afslut'))) return;

  session.sets = done;
  state.exState = applySession(state.exState, session, {
    settings: state.settings, prefs: state.exPrefs, experience: state.profile.experience,
  });
  session.run = ran ? session.run : null;
  session.restUntil = null;
  delete session.confirmed;
  delete session.asking;
  session.finishedAt = new Date().toISOString();
  advanceQueue(state.program, session.dayId);
  const summary = summarise(state, session);
  await ctx.save();
  stopTimer();
  cancelRestNotice();
  allowSleep();
  ctx.summary = { ...summary, name: session.dayName, run: session.run };
  ctx.render();
}

export function summaryPage(ctx) {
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
