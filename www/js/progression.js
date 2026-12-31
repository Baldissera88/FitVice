// Progression, warm-ups, plates, records and input sanity. Pure: no DOM, no storage.

import { exerciseById, loadType, usesWeight, MAX_LEVEL } from './library.js';
import { daysBetween, isoDate, epley } from './nutrition.js';

export const DEFAULT_GEAR = { barKg: 20, plates: [25, 20, 15, 10, 5, 2.5, 1.25], dumbbellStep: 2 };
export const EFFORT = { easy: 'For let', right: 'Passende', hard: 'Hårdt' };

const gearSettings = (s = {}) => ({
  barKg: s.barKg > 0 ? s.barKg : DEFAULT_GEAR.barKg,
  plates: Array.isArray(s.plates) && s.plates.some((p) => p > 0) ? s.plates.filter((p) => p > 0) : DEFAULT_GEAR.plates,
  dumbbellStep: s.dumbbellStep > 0 ? s.dumbbellStep : DEFAULT_GEAR.dumbbellStep,
});

const fmt = (n) => String(Math.round(n * 100) / 100).replace('.', ',');
const round2 = (n) => Math.round(n * 100) / 100;
const percent = (from, to) => Math.round((1 - to / from) * 100);
const LOWER = new Set(['quads', 'hamstrings', 'glutes', 'calves']);

export const isWork = (set) => set.type !== 'warmup';
/** Sets that count: ticked, with reps, and not warm-ups. */
export const workSets = (sets) => (sets || []).filter((s) => s.done && s.reps > 0 && isWork(s));

/** Rep range for the exercise actually performed (bodyweight and timed differ). */
export function repRange(item, ex) {
  if (ex.timed) return { repMin: 30, repMax: 60 };
  if (['bodyweight', 'band'].includes(loadType(ex))) return { repMin: item.repMin, repMax: item.repMax + 5 };
  return { repMin: item.repMin, repMax: item.repMax };
}

// ---------- Loading ----------

/** Per-side sums (in units of 0.25 kg) that can be built from the plate set, up to `max`. */
function sideSums(plates, max) {
  const units = plates.map((p) => Math.round(p * 4)).filter((p) => p > 0);
  const ok = new Array(max + 1).fill(false);
  ok[0] = true;
  for (let i = 1; i <= max; i++) ok[i] = units.some((u) => u <= i && ok[i - u]);
  return ok;
}

function barbellLoad(kg, settings, direction) {
  const { barKg, plates } = gearSettings(settings);
  if (kg < barKg || (kg === barKg && !(direction > 0))) return barKg;
  const want = (kg - barKg) * 2; // per side in quarter kilos
  const max = Math.ceil(want) + Math.round(Math.max(...plates) * 4);
  const ok = sideSums(plates, max);
  let best = 0;
  for (let i = 0; i <= max; i++) {
    if (!ok[i]) continue;
    if (direction > 0 && i > want + 1e-9) return barKg + i / 2;
    if (direction < 0 && i >= want - 1e-9) break;
    if (!direction && Math.abs(i - want) >= Math.abs(best - want)) continue;
    best = i;
  }
  return barKg + best / 2;
}

const gridFor = (ex, settings, step) => step
  || { barbell: 2.5, machine: 2.5, dumbbell: gearSettings(settings).dumbbellStep, kettlebell: 4 }[loadType(ex)] || 1;

/** The nearest weight that can actually be loaded for this exercise. */
export function roundToLoadable(kg, ex, settings, step) {
  if (loadType(ex) === 'barbell') return barbellLoad(kg, settings, 0);
  const grid = gridFor(ex, settings, step);
  return round2(Math.max(grid, Math.round(kg / grid) * grid));
}

export function increment(ex, kg, settings, step) {
  if (step > 0) return step;
  const lower = LOWER.has(ex.muscle);
  switch (loadType(ex)) {
    case 'barbell':
    case 'machine': return lower ? 5 : 2.5;
    case 'dumbbell': return gearSettings(settings).dumbbellStep;
    case 'kettlebell': return 4;
    default: return 0;
  }
}

/** The next weight above `kg` that can be loaded. */
function nextStep(kg, ex, settings, step) {
  if (loadType(ex) === 'barbell') return barbellLoad(kg, settings, 1);
  const grid = gridFor(ex, settings, step);
  return round2((Math.floor(kg / grid + 1e-9) + 1) * grid);
}

const RAISE_MAX = 0.1;
const SINGLE_STEP_MAX = 0.2;
/** After the widened rep target is reached, the biggest step still taken. */
const WIDENED_STEP_MAX = 0.5;
const WIDEN_MAX = 4;

/**
 * The weight to move up to: at most 10 % more, or else the smallest step if that
 * is within 20 %. Null when the equipment offers nothing that close.
 */
function raised(kg, ex, settings, step) {
  let next = round2(kg + increment(ex, kg, settings, step));
  if (loadType(ex) === 'barbell') next = barbellLoad(next, settings, 0);
  if (next > kg && next <= kg * (1 + RAISE_MAX) + 1e-9) return next;
  const small = nextStep(kg, ex, settings, step);
  return small > kg && small <= kg * (1 + SINGLE_STEP_MAX) + 1e-9 ? small : null;
}

/** About `share` lighter, never below 80 % of `kg`; `kg` itself when nothing lies in between. */
function lowered(kg, share, ex, settings, step) {
  const grid = gridFor(ex, settings, step);
  const barbell = loadType(ex) === 'barbell';
  let next = roundToLoadable(kg * (1 - share), ex, settings, step);
  if (next >= kg) next = barbell ? barbellLoad(kg, settings, -1) : round2(kg - grid);
  const least = kg * 0.8;
  if (next < least - 1e-9) next = barbell ? barbellLoad(least - 1e-6, settings, 1) : round2(Math.ceil(least / grid - 1e-9) * grid);
  return next > 0 && next <= kg ? next : kg;
}

/** Plates for one side of the bar, heaviest first. */
export function plates(kg, bar = DEFAULT_GEAR.barKg, plateSet = DEFAULT_GEAR.plates) {
  const total = barbellLoad(kg, { barKg: bar, plates: plateSet }, 0);
  let left = Math.round((total - bar) * 2); // quarter kilos per side
  const sorted = plateSet.filter((p) => p > 0).slice().sort((a, b) => b - a);
  const ok = sideSums(sorted, Math.max(0, left));
  const perSide = [];
  while (left > 0) {
    const plate = sorted.find((p) => Math.round(p * 4) <= left && ok[left - Math.round(p * 4)]);
    if (!plate) break;
    perSide.push(plate);
    left -= Math.round(plate * 4);
  }
  return { perSide, total, exact: Math.abs(total - kg) < 0.01 };
}

/** Warm-up sets before the work weight: a ramp for heavy compounds, one light set otherwise. */
export function warmupRamp(workKg, ex, settings) {
  if (!usesWeight(ex) || ex.timed || !(workKg > 0)) return [];
  const heavy = ex.compound && ['barbell', 'machine'].includes(loadType(ex));
  const steps = heavy ? [[0.5, 8], [0.7, 5], [0.85, 2]] : [[0.5, 8]];
  const out = [];
  for (const [share, reps] of steps) {
    const kg = roundToLoadable(workKg * share, ex, settings);
    if (kg < workKg && !out.some((s) => s.kg === kg)) out.push({ kg, reps });
  }
  return out;
}

// ---------- Progression (double progression) ----------

/** Whether there is a harder variant that suits the lifter's experience. */
const canPromote = (ex, experience) => !!ex.harder && exerciseById(ex.harder).level <= (MAX_LEVEL[experience] || 3);

/** The weight most work sets were done at; a tie goes to the prescribed weight, else the lower. */
function workingWeight(done, prescribed) {
  const count = new Map();
  for (const s of done) count.set(s.kg || 0, (count.get(s.kg || 0) || 0) + 1);
  const most = Math.max(...count.values());
  const tied = [...count.keys()].filter((kg) => count.get(kg) === most);
  return tied.includes(prescribed) ? prescribed : Math.min(...tied);
}

/**
 * Returns a new exState with the result of one exercise applied.
 * `sets` are the logged sets for this exercise, `item` the program item.
 * opts: { effort, readiness, date, settings, step, experience }
 */
export function applyResult(exState, exId, sets, item, opts = {}) {
  const ex = exerciseById(exId);
  const done = workSets(sets);
  if (!ex || !done.length) return exState;
  const prev = exState[exId] || { kg: 0, failStreak: 0 };
  const { effort = null, readiness = 'normal', settings, step } = opts;
  const date = opts.date || isoDate();
  const { repMin, repMax } = repRange(item, ex);
  const weighted = usesWeight(ex);
  const kg = weighted ? workingWeight(done, prev.kg) : 0;
  // Reps are judged on the sets at the working weight; one-off sets only count for records.
  const at = weighted ? done.filter((s) => (s.kg || 0) === kg) : done;
  const planned = item.sets || done.length;
  const complete = done.length >= planned;
  const widen = weighted && prev.kg === kg ? prev.widen || 0 : 0;
  const goal = repMax + widen;
  const enough = complete && at.length >= Math.min(planned, done.length) - 1;
  const top = enough && at.every((s) => s.reps >= goal);
  const nearTop = enough && at.every((s) => s.reps >= goal - 1);
  const total = at.reduce((n, s) => n + s.reps, 0);
  // Stopping early with every set on target is not a failure; tiring on the last set is not either.
  const cutShort = !complete && at.every((s) => s.reps >= repMin);
  const needed = Math.max(1, Math.min(planned, at.length + Math.max(0, planned - done.length)));
  const miss = readiness !== 'low' && !cutShort && (at[0].reps < repMin || total < 0.85 * needed * repMin);
  const worst = Math.min(...at.map((s) => s.reps));
  const gap = prev.last ? daysBetween(prev.last, date) : 0;

  const next = {
    kg, lastKg: kg, last: date, reps: null, failStreak: 0, lastTopHit: top, topStreak: top ? (prev.topStreak || 0) + 1 : 0,
    deloaded: false, held: false, promote: false, kind: 'same', reason: '', widen: 0,
  };
  const unit = ex.timed ? 'sekunder' : 'gentagelser';

  if (readiness === 'low') {
    // A tired day changes nothing: the load is held and nothing counts against the lifter.
    next.kg = weighted && prev.kg && gap < 14 ? prev.kg : kg;
    next.failStreak = prev.failStreak || 0;
    next.topStreak = prev.topStreak || 0;
    next.lastTopHit = false;
    next.widen = weighted && next.kg === prev.kg ? prev.widen || 0 : 0;
    next.reps = weighted ? null : prev.reps ?? Math.max(repMin, Math.min(repMax, worst));
    next.reason = 'Sidst var du træt, så vi holder niveauet.';
    return { ...exState, [exId]: next };
  }

  if (miss) next.failStreak = (prev.failStreak || 0) + (effort === 'hard' ? 2 : 1);
  const deload = next.failStreak >= 2;

  if (weighted) {
    const easy = effort === 'easy' && nearTop;
    const hold = top && effort === 'hard' && !prev.held;
    next.widen = widen;
    if (deload && kg > 0) {
      next.kg = lowered(kg, 0.1, ex, settings, step);
      next.deloaded = true;
      next.failStreak = 0;
      next.widen = 0;
      next.kind = 'deload';
      const cause = `Du kom under ${repMin} ${unit} ${effort === 'hard' && !(prev.failStreak > 0) ? 'og det føltes hårdt' : 'to gange i træk'}`;
      next.reason = next.kg < kg
        ? `${cause}, så vægten går ${percent(kg, next.kg)} % ned til ${fmt(next.kg)} kg.`
        : `${cause}. Der er ingen passende lettere vægt, så bliv ved ${fmt(kg)} kg og byg op fra ${repMin}.`;
    } else if (hold) {
      next.held = true;
      next.reason = `Alle sæt ramte ${goal}, men det var hårdt. Tag ${fmt(kg)} kg en gang til, før den går op.`;
    } else if ((top || easy) && kg > 0) {
      const up = raised(kg, ex, settings, step);
      const single = nextStep(kg, ex, settings, step);
      if (up != null) {
        next.kg = up;
        next.kind = 'up';
        next.widen = 0;
        next.reason = easy && !top
          ? `Det føltes let sidst, så vægten går ${fmt(up - kg)} kg op.`
          : `Du ramte ${goal} på alle sæt sidst, så vægten går ${fmt(up - kg)} kg op.`;
      } else if (widen < WIDEN_MAX) {
        next.widen = widen + 2;
        next.reason = `Næste vægt er et for stort spring endnu, så gå efter ${repMax + next.widen} ${unit} først.`;
      } else if (single > kg && single <= kg * (1 + WIDENED_STEP_MAX) + 1e-9) {
        next.kg = single;
        next.kind = 'up';
        next.widen = 0;
        next.reason = `Du har nået ${goal} ${unit}, så nu går vægten op til ${fmt(single)} kg.`;
      } else {
        next.reason = `Næste vægt, du kan lave, er ${fmt(single)} kg, og det er et for stort spring. Bliv ved ${fmt(kg)} kg. Mindre vægtskiver gør det muligt at gå op.`;
      }
    } else if (miss) {
      next.reason = `Sidst kom du under ${repMin}. Samme vægt igen.`;
    } else {
      next.reason = `Samme vægt, til alle sæt når ${goal}.`;
    }
  } else {
    const stride = ex.timed ? 5 : 1;
    const bump = effort === 'easy' && nearTop ? stride * 2 : stride;
    next.reps = Math.min(repMax, Math.max(repMin, worst + bump));
    if (deload) {
      next.reps = repMin;
      next.failStreak = 0;
      next.deloaded = true;
      next.kind = 'deload';
      next.reason = `To svære pas i træk, så vi starter igen fra ${repMin} ${unit}.`;
    } else if (next.topStreak >= 2 && canPromote(ex, opts.experience)) {
      next.promote = true;
      next.kind = 'harder';
      next.reason = `Du har ramt ${repMax} på alle sæt to pas i træk.`;
    } else if (top) {
      next.kind = 'up';
      next.reason = canPromote(ex, opts.experience) ? `Du ramte ${repMax} på alle sæt. Gør det en gang til, så er du klar til næste variant.` : `Du ramte ${repMax} på alle sæt.`;
    } else {
      next.reason = `Din laveste serie var ${worst}. Gå efter ${next.reps}.`;
    }
  }
  return { ...exState, [exId]: next };
}

/**
 * What to aim for next time. `history` is the exState map.
 * opts: { today, readiness, settings, step }
 */
export function nextTarget(exId, history, item, opts = {}) {
  const ex = exerciseById(exId);
  const base = repRange(item, ex);
  const { repMin } = base;
  const unit = ex.timed ? 'sekunder' : 'gentagelser';
  const entry = history?.[exId];
  const weighted = usesWeight(ex);
  // The widened rep target belongs to the weight it was set at.
  const repMax = base.repMax + (weighted && entry?.widen ? entry.widen : 0);
  const range = { repMin, repMax };

  if (!entry || (weighted && !entry.kg)) {
    const aim = ex.timed ? repMin : Math.round((repMin + repMax) / 2);
    const text = weighted
      ? ex.timed ? `Vælg en vægt du kan holde i ${aim} sekunder med lidt i reserve` : `Vælg en vægt du kan tage ${aim} gange med 2 i reserve`
      : ex.timed ? `Hold ${aim} sekunder med god teknik` : `Tag ${aim} gode gentagelser, og stop med 2 i reserve`;
    return { ...range, kg: null, reps: aim, kind: 'first', text, reason: 'Første gang, så vi finder dit udgangspunkt.' };
  }

  let { kind = entry.deloaded ? 'deload' : entry.lastTopHit ? 'up' : 'same', reason = '' } = entry;
  if (kind === 'harder' && !canPromote(ex, opts.experience)) kind = 'same';
  let kg = weighted ? entry.kg : 0;
  let reps = weighted ? (kind === 'deload' ? repMax : kind === 'up' ? repMin : repMax) : entry.reps || repMin;

  const gap = entry.last ? daysBetween(entry.last, opts.today || isoDate()) : 0;
  if (gap >= 14) {
    const share = gap >= 28 ? 0.2 : 0.1;
    const from = entry.lastKg || entry.kg;
    if (weighted) kg = lowered(from, share, ex, opts.settings, opts.step);
    else reps = Math.max(ex.timed ? 10 : 1, Math.round(reps * (1 - share)));
    kind = 'break';
    reason = `Der er gået ${gap} dage siden sidst, så vi starter ${share * 100} % lavere.`;
  } else if (opts.readiness === 'low') {
    if (weighted && entry.lastKg) kg = Math.min(kg, entry.lastKg);
    kind = 'hold';
    reason = 'Du er træt i dag, så vi holder vægten.';
  }

  const nice = fmt(kg);
  let text;
  if (kind === 'harder' && ex.harder) {
    text = `Klar til en sværere variant: ${exerciseById(ex.harder).name}`;
    return { ...range, kg, reps: repMax, kind, harderId: ex.harder, promote: true, text, reason };
  }
  if (weighted) {
    if (kind === 'deload') text = kg < entry.lastKg ? `Let uge: ${nice} kg (${percent(entry.lastKg, kg)} % ned), byg op igen` : `Let uge: ${nice} kg, byg op fra ${repMin} ${unit}`;
    else if (kind === 'up') text = `Op i vægt: ${nice} kg, mindst ${repMin} ${unit}`;
    else if (kind === 'break') text = `Rolig start: ${nice} kg`;
    else text = `${nice} kg, gå efter ${repMax} ${unit} i alle sæt`;
    if (ex.timed) reps = repMax;
    if (kind === 'deload' && !(kg < entry.lastKg)) reps = repMin;
  } else if (entry.lastTopHit && kind !== 'break') {
    text = ex.timed ? `Hold ${reps} ${unit} og spænd hårdere` : `Du rammer toppen. Sænk tempoet og tag ${reps} ${unit}`;
  } else {
    text = `Gå efter ${reps} ${unit} i alle sæt`;
  }
  return { ...range, kg, reps, kind, text, reason: reason || 'Vi bygger videre på sidst.' };
}

/** Finished sessions, oldest first. */
const chronological = (sessions) => (sessions || []).filter((s) => s.finishedAt)
  .slice().sort((a, b) => a.startedAt.localeCompare(b.startedAt));

/** The sets of one session grouped by plan slot and exercise, with the plan item. */
export function sessionGroups(session) {
  const groups = new Map();
  for (const set of session.sets || []) {
    const key = `${set.i ?? 0}|${set.exId}`;
    if (!groups.has(key)) groups.set(key, { exId: set.exId, index: set.i ?? 0, sets: [] });
    groups.get(key).sets.push(set);
  }
  return [...groups.values()].map((g) => {
    const entry = session.plan?.[g.index];
    const count = workSets(g.sets).length;
    return {
      ...g,
      item: entry || { sets: count, repMin: 6, repMax: 10 },
      effort: entry && entry.exId === g.exId ? entry.effort || null : null,
    };
  });
}

export function applySession(exState, session, { settings, prefs, experience } = {}) {
  let out = exState;
  for (const g of sessionGroups(session)) {
    out = applyResult(out, g.exId, g.sets, g.item, {
      effort: g.effort, readiness: session.readiness, date: isoDate(new Date(session.startedAt)),
      settings, step: prefs?.[g.exId]?.step, experience,
    });
  }
  return out;
}

/** Recomputes all progression state from the log, so the log can be edited safely. */
export const rebuildExState = (sessions, opts) => chronological(sessions).reduce((state, s) => applySession(state, s, opts), {});

// ---------- Records and sanity ----------

/** Per exercise: best e1RM, heaviest weight, most reps at each weight and overall. */
export function records(sessions) {
  const out = {};
  for (const s of chronological(sessions)) {
    const date = isoDate(new Date(s.startedAt));
    for (const set of workSets(s.sets)) {
      const r = (out[set.exId] ??= { e1rm: null, heaviest: null, mostReps: null, repsAt: {} });
      const kg = set.kg || 0;
      const e1rm = kg > 0 ? epley(kg, set.reps) : 0;
      if (e1rm > (r.e1rm?.value || 0) + 1e-9) r.e1rm = { value: e1rm, kg, reps: set.reps, date };
      if (kg > 0 && (!r.heaviest || kg > r.heaviest.kg || (kg === r.heaviest.kg && set.reps > r.heaviest.reps))) r.heaviest = { kg, reps: set.reps, date };
      if (!r.mostReps || set.reps > r.mostReps.reps) r.mostReps = { kg, reps: set.reps, date };
      if (!r.repsAt[kg] || set.reps > r.repsAt[kg].reps) r.repsAt[kg] = { reps: set.reps, date };
    }
  }
  return out;
}

/** True when the set beats an existing record. A first attempt is not a record. */
export function beatsRecord(record, ex, set) {
  if (!record || !set.done || !isWork(set) || !(set.reps > 0)) return false;
  if (!usesWeight(ex)) return set.reps > (record.mostReps?.reps || Infinity);
  const kg = set.kg || 0;
  if (!(kg > 0) || !record.heaviest) return false;
  if (kg > record.heaviest.kg) return true;
  if (!ex.timed && record.e1rm && epley(kg, set.reps) > record.e1rm.value + 0.01) return true;
  return !!record.repsAt[kg] && set.reps > record.repsAt[kg].reps;
}

/**
 * Catches typos before they are saved. `sessions` is the log to compare with,
 * `extra` any sets already logged today.
 */
export function plausible(exId, kg, reps, sessions, extra = []) {
  const ex = exerciseById(exId);
  const logged = [...chronological(sessions).flatMap((s) => s.sets), ...extra].filter((s) => s.exId === exId && s.done && isWork(s));
  const best = Math.max(0, ...logged.map((s) => s.kg || 0));
  if (kg != null && (kg > 500 || (best > 0 && kg > best * 1.3 + 1e-9))) {
    const tenth = kg / 10;
    const suggestion = best > 0 && tenth >= best * 0.7 && tenth <= best * 1.3 ? round2(tenth) : null;
    return {
      ok: false, field: 'kg', suggestion,
      message: best > 0 ? `${fmt(kg)} kg er meget mere end din hidtil bedste på ${fmt(best)} kg.` : `${fmt(kg)} kg lyder forkert.`,
    };
  }
  const limit = ex?.timed ? 900 : 100;
  if (reps != null && reps > limit) {
    return { ok: false, field: 'reps', suggestion: null, message: `${fmt(reps)} ${ex?.timed ? 'sekunder' : 'gentagelser'} lyder forkert.` };
  }
  return { ok: true };
}
