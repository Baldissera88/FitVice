// Split builder, exercise selection and weekly volume. Pure: no DOM, no storage.

import { EXERCISES, MUSCLES, PLACES, GEAR_NAMES, exerciseById, MAX_LEVEL } from './library.js';

export * from './library.js';
export * from './progression.js';

const ALL_GEAR = ['gym', ...Object.keys(GEAR_NAMES)];

// ---------- Gear and places ----------

export function enabledPlaces(profile) {
  const eq = profile.equipment || {};
  const places = Object.keys(PLACES).filter((p) => eq[p]);
  return places.length ? places : ['bodyweight'];
}

export function gearForPlace(profile, place) {
  if (place === 'gym') return [...ALL_GEAR];
  if (place === 'homeGear') return Object.keys(GEAR_NAMES).filter((g) => profile.homeItems?.[g]);
  return [];
}

export const primaryPlace = (profile) => enabledPlaces(profile)[0];

export const hasGear = (ex, gear) => ex.needs.every((n) => gear.includes(n));

// ---------- Slot resolution ----------

// Barbell lifts a beginner should not meet first when a more stable variant is at hand.
const BEGINNER_LATER = ['back-squat', 'deadlift'];

const candidatesFor = (slot, gear) => EXERCISES.filter(
  (e) => e.muscle === slot.muscle && !!e.mobility === !!slot.mobility && hasGear(e, gear),
);

/** Level-appropriate candidates, or the easiest ones there are when none qualifies. */
function atLevel(list, maxLevel) {
  const fit = list.filter((e) => e.level <= maxLevel);
  if (fit.length || !list.length) return fit;
  const lowest = Math.min(...list.map((e) => e.level));
  return list.filter((e) => e.level === lowest);
}

/**
 * Best exercise for a movement slot with the gear at hand, or null when every
 * candidate is excluded. Owned gear outranks everything but the user's own choice.
 */
export function resolveExercise(slot, availableGear, exState = {}, { preferred, exclude = [], avoid = [], experience } = {}) {
  const fresh = candidatesFor(slot, availableGear).filter((e) => !exclude.includes(e.id));
  const wanted = fresh.find((e) => e.id === preferred);
  if (wanted) return wanted;
  const loaded = (e) => e.needs.length && (slot.compound ? e.compound : !(e.compound && e.muscle === 'core'));
  const score = (e) => (loaded(e) ? 1000 : 0)
    + (e.compound === !!slot.compound ? 200 : 0)
    + (e.pattern === slot.pattern ? 100 : 0)
    + (!!e.rear === !!slot.rear ? 50 : 0)
    + (exState[e.id] ? 20 : 0)
    - (avoid.includes(e.id) ? 30 : 0)
    - (experience === 'new' && BEGINNER_LATER.includes(e.id) ? 150 : 0);
  // With machines and cables at hand, the app does not pick a band exercise on its own.
  const stationary = candidatesFor(slot, availableGear).some((e) => e.needs.includes('gym'));
  const pool = stationary ? fresh.filter((e) => !e.needs.includes('bands')) : fresh;
  // Array.sort is stable, so library order breaks ties.
  return atLevel(pool, MAX_LEVEL[experience] || 3).sort((a, b) => score(b) - score(a))[0] || null;
}

/** Other exercises that fill the same slot, closest matches first. */
export function alternatives(slot, gear, currentId) {
  const rank = (e) => (e.pattern === slot.pattern ? 2 : 0) + (e.compound === !!slot.compound ? 1 : 0);
  return candidatesFor(slot, gear).filter((e) => e.id !== currentId).sort((a, b) => rank(b) - rank(a));
}

// ---------- Split templates ----------

const slot = (muscle, pattern, compound = false) => ({ muscle, pattern, compound });
const S = {
  squat: slot('quads', 'squat', true), lunge: slot('quads', 'lunge', true),
  hinge: slot('hamstrings', 'hinge', true), glute: slot('glutes', 'hinge', true),
  bench: slot('chest', 'push-h', true), press: slot('shoulders', 'push-v', true),
  row: slot('back', 'pull-h', true), pulldown: slot('back', 'pull-v', true),
  fly: slot('chest', 'isolation'), lateral: slot('shoulders', 'isolation'),
  rear: { ...slot('shoulders', 'isolation'), rear: true },
  curl: slot('biceps', 'isolation'), triceps: slot('triceps', 'isolation'),
  legExt: slot('quads', 'isolation'), legCurl: slot('hamstrings', 'isolation'),
  calf: slot('calves', 'isolation'), core: slot('core', 'core'),
  mobHam: { ...slot('hamstrings', 'core'), mobility: true },
  mobBack: { ...slot('back', 'core'), mobility: true },
  mobHip: { ...slot('quads', 'core'), mobility: true },
  mobChest: { ...slot('chest', 'core'), mobility: true },
};

const T = {
  full1: ['Hele kroppen', 'Alle store muskelgrupper', 'squat bench row hinge press pulldown curl triceps calf core'],
  fullA: ['Hele kroppen A', 'Squat, pres og roning', 'squat bench row hinge lateral triceps core'],
  fullB: ['Hele kroppen B', 'Hofte, skuldre og træk', 'hinge press pulldown lunge bench curl calf'],
  fullC: ['Hele kroppen C', 'Ben, bryst og ryg', 'squat bench pulldown glute row press curl core'],
  upperA: ['Overkrop A', 'Bryst og ryg', 'bench row press pulldown fly lateral curl triceps'],
  upperB: ['Overkrop B', 'Skuldre og træk', 'press pulldown bench row fly triceps curl'],
  lowerA: ['Underkrop A', 'Squat og baglår', 'squat hinge lunge legCurl calf core'],
  lowerB: ['Underkrop B', 'Hofte og balder', 'hinge squat glute legExt calf core'],
  push: ['Push', 'Bryst, skuldre og triceps', 'bench press bench fly lateral triceps'],
  pushB: ['Push B', 'Skuldre, bryst og triceps', 'press bench bench lateral fly triceps'],
  pull: ['Pull', 'Ryg og biceps', 'pulldown row row rear curl curl'],
  pullB: ['Pull B', 'Ryg og biceps', 'row pulldown row rear curl core'],
  legs: ['Ben', 'Forlår, baglår og lægge', 'squat hinge lunge legCurl calf core'],
  legsB: ['Ben B', 'Balder og baglår', 'hinge squat glute legExt calf core'],
  easy: ['Let dag', 'Gang eller let løb, smidighed og core', 'mobHam mobHip mobBack mobChest core core'],
  run: ['Løbedag', 'Løb, smidighed og core', 'mobHam mobHip mobBack core core'],
};

function splitFor(days, running) {
  const plain = {
    1: ['full1'], 2: ['fullA', 'fullB'], 3: ['fullA', 'fullB', 'fullC'],
    4: ['upperA', 'lowerA', 'upperB', 'lowerB'],
    5: ['upperA', 'lowerA', 'push', 'pull', 'legsB'],
    6: ['push', 'pull', 'legs', 'pushB', 'pullB', 'legsB'],
    7: ['push', 'pull', 'legs', 'pushB', 'pullB', 'legsB', 'easy'],
  };
  const withRun = {
    5: ['upperA', 'lowerA', 'upperB', 'lowerB', 'run'],
    6: ['push', 'pull', 'legs', 'upperA', 'lowerB', 'run'],
    7: ['push', 'pull', 'legs', 'pushB', 'pullB', 'legsB', 'run'],
  };
  return (running && withRun[days]) || plain[days];
}

// Slots a day may take on besides its template, to cover gaps and use the time.
const EXTRAS = {
  full: 'glute row curl triceps calf core lateral legCurl rear legExt',
  upper: 'curl triceps lateral rear row fly core',
  lower: 'glute legCurl legExt calf core lunge',
  push: 'triceps lateral fly core rear row',
  pull: 'curl row rear core pulldown',
  legs: 'glute legExt calf core legCurl',
};
const extrasFor = (tpl) => (EXTRAS[tpl.replace(/[0-9A-Z]+$/, '')] || '').split(' ').filter(Boolean);

const slotKey = (s, seen) => {
  const id = `${s.muscle}|${s.pattern}`;
  seen[id] = (seen[id] || 0) + 1;
  return `${id}|${seen[id]}`;
};

/** Template slots of a split with their week-wide identity keys. */
function templateSlots(keys) {
  const seen = {};
  return keys.map((key) => T[key][2].split(' ').map((name) => ({ slot: S[name], key: slotKey(S[name], seen) })));
}

// ---------- Volume and time ----------

const WEEKLY_BASE = { new: 8, some: 12, trained: 16 };
const WEEKLY_CEILING = { new: 14, some: 18, trained: 22 };
const MUSCLE_FACTOR = { chest: 1, back: 1.1, quads: 1, shoulders: 0.8, hamstrings: 0.8, biceps: 0.6, triceps: 0.6, glutes: 0.6, calves: 0.5, core: 0.6 };
export const MAJOR_MUSCLES = ['chest', 'back', 'shoulders', 'quads', 'hamstrings', 'glutes'];
const WARMUP_MIN = 5;
const WORK_SECONDS = 40;
export const MAX_PRIORITY_SETS = 4;
const PRIORITY_ITEM_CAP = 6;

const setMinutes = (item) => (item.slot.mobility ? 1.5 : (WORK_SECONDS + (item.restSec || 0)) / 60);
const exactMinutes = (day) => day.items.reduce((sum, it) => sum + it.sets * setMinutes(it), WARMUP_MIN)
  + (day.run && !day.run.optional ? day.run.minutes : 0);

/** Estimated session length, including warm-up and any required run. */
export const estimateMinutes = (day) => Math.round(exactMinutes(day));

function repScheme(goal, compound) {
  if (goal === 'health') return compound ? { repMin: 8, repMax: 12, restSec: 90 } : { repMin: 12, repMax: 15, restSec: 60 };
  const short = goal === 'fatloss';
  return compound ? { repMin: 6, repMax: 10, restSec: short ? 90 : 150 } : { repMin: 10, repMax: 15, restSec: short ? 45 : 75 };
}

const isPush = (s) => !s.mobility && (s.muscle === 'chest' || s.muscle === 'triceps' || (s.muscle === 'shoulders' && !s.rear));
const isPull = (s) => !s.mobility && (s.muscle === 'back' || s.muscle === 'biceps' || !!s.rear);
const isHeavyHinge = (s) => s.compound && s.pattern === 'hinge' && s.muscle === 'hamstrings';

const HINGE_CAP = { new: 2, some: 3, trained: 4 };

/** Later rounds raise the cap, compounds first, only while the time budget is still open. */
function itemCap(s, experience, raised) {
  if (isHeavyHinge(s)) return HINGE_CAP[experience] || HINGE_CAP.some;
  if (s.muscle === 'core') return 3;
  const cap = s.compound ? 4 : 3;
  return cap + (raised >= (s.compound ? 1 : 2) ? 1 : 0);
}

const allItems = (days) => days.flatMap((d) => d.items);
const totalFor = (days, test) => allItems(days).reduce((n, it) => n + (test(it.slot) ? it.sets : 0), 0);
const muscleTotal = (days, muscle) => totalFor(days, (s) => !s.mobility && s.muscle === muscle);
const balanced = (days, extraPush = 0) => totalFor(days, isPull) >= 0.9 * (totalFor(days, isPush) + extraPush);

/**
 * Hands out sets from nothing: first every major muscle gets covered, then sets
 * are added where the week is furthest behind until the time budget is used.
 * `days` carry `pool` (every slot they may use) and `items` (slots with sets).
 */
function allocate(days, { minutes, experience, capacity }) {
  const hard = minutes * 1.05;
  const base = WEEKLY_BASE[experience] || WEEKLY_BASE.some;
  const ceiling = WEEKLY_CEILING[experience] || WEEKLY_CEILING.some;
  const target = (m) => Math.max(2, Math.round(base * MUSCLE_FACTOR[m]));
  const strength = days.filter((d) => !d.light);
  const maxItems = minutes >= 75 ? 11 : 8;
  const roomFor = (day, it) => it.sets > 0 || (day.items.filter((x) => x.slot.muscle === it.slot.muscle && !x.slot.mobility).length < capacity[it.slot.muscle]
    && day.items.length < maxItems);
  // Within a muscle no isolation exercise gets more sets than a compound one.
  const ordered = (it, add, items = allItems(days)) => {
    const sets = it.sets + add;
    return items.every((x) => x === it || !x.sets || x.slot.mobility || x.slot.muscle !== it.slot.muscle
      || (it.slot.compound ? x.slot.compound || x.sets <= sets : !x.slot.compound || x.sets >= sets));
  };
  const put = (day, it, add) => {
    if (!it.sets) {
      day.items.push(it);
      day.items.sort((a, b) => day.pool.indexOf(a) - day.pool.indexOf(b));
    }
    it.sets += add;
  };
  const fits = (day, it, add, limit) => exactMinutes(day) + add * setMinutes(it) <= limit + 1e-9;

  // Mobility work on easy days is fixed.
  for (const day of days) for (const it of day.pool) if (it.slot.mobility) put(day, it, 2);

  const cover = (muscle) => {
    const options = strength.flatMap((day) => day.pool
      .filter((it) => !it.sets && !it.slot.mobility && it.slot.muscle === muscle)
      .map((it) => ({ day, it })));
    options.sort((a, b) => (Number(b.it.slot.compound) - Number(a.it.slot.compound))
      || (Number(a.it.extra) - Number(b.it.extra))
      || (exactMinutes(a.day) - exactMinutes(b.day)));
    const ok = options.find(({ day, it }) => roomFor(day, it) && fits(day, it, 2, hard) && ordered(it, 2)
      && (!isPush(it.slot) || balanced(days, 2)));
    if (ok) put(ok.day, ok.it, 2);
    return !!ok;
  };
  for (const muscle of ['quads', 'back', 'chest', 'hamstrings', 'back', 'shoulders', 'glutes']) {
    if (muscle === 'shoulders' && !balanced(days, 2)) cover('back') || cover('biceps');
    // Without room on the pull side, shoulders are covered by rear-delt work.
    cover(muscle);
  }

  // Core on easy and run days, where it fits.
  for (const day of days.filter((d) => d.light)) {
    for (const it of day.pool) {
      if (it.slot.muscle === 'core' && !it.slot.mobility && roomFor(day, it) && fits(day, it, 2, hard)) put(day, it, 2);
    }
  }

  for (let raised = 0; ;) {
    let best = null;
    // Totals once per step; every candidate is judged against the same week.
    const items = allItems(days);
    const totals = {};
    let push = 0;
    let pull = 0;
    for (const x of items) {
      if (x.slot.mobility) continue;
      totals[x.slot.muscle] = (totals[x.slot.muscle] || 0) + x.sets;
      if (isPush(x.slot)) push += x.sets;
      else if (isPull(x.slot)) pull += x.sets;
    }
    for (const day of strength) {
      const used = exactMinutes(day);
      for (const it of day.pool) {
        if (it.slot.mobility) continue;
        const m = it.slot.muscle;
        const add = it.sets ? 1 : 2;
        if (it.sets + add > itemCap(it.slot, experience, raised) || !roomFor(day, it)) continue;
        const have = totals[m] || 0;
        const filling = used < minutes * 0.9;
        // Up to five days, a day still far short in the last round may go a little past the weekly ceiling.
        const stretch = raised === 2 && used < minutes * 0.85 && strength.length <= 5;
        if (have + add > ceiling + (stretch ? 4 : 0)) continue;
        if (!filling && have >= target(m)) continue;
        if (!fits(day, it, add, filling ? hard : minutes)) continue;
        if ((isPush(it.slot) && pull < 0.9 * (push + add)) || !ordered(it, add, items)) continue;
        const score = (target(m) - have) / target(m)
          + (have === 0 ? 1 : 0)
          + (it.slot.compound ? 0.3 : 0)
          + (it.extra && !it.sets ? -0.1 : 0)
          + (1 - used / minutes) * 0.5;
        if (!best || score > best.score) best = { day, it, add, score };
      }
    }
    if (best) put(best.day, best.it, best.add);
    else if (raised < 2) raised += 1;
    else break;
  }
}

/** Where time is taken from first: legs, arms and core, before the big upper-body muscles. */
const TRIM_FIRST = ['quads', 'hamstrings', 'glutes', 'calves', 'core', 'biceps', 'triceps'];

/**
 * Frees time on `day` by trimming non-priority work, compound lifts last, never
 * below a muscle's floor and never so that pull ends under 90 % of push.
 * `coming` is the number of push sets about to be added.
 */
function makeRoom(days, day, need, { prio, floors, limit, coming = 0, keepPull = false }) {
  const snapshot = day.items.map((it) => [it, it.sets]);
  const list = day.items.slice();
  while (exactMinutes(day) + need > limit + 1e-9) {
    const options = [];
    for (const it of day.items) {
      const m = it.slot.muscle;
      if (it.slot.mobility || prio[m] || (keepPull && isPull(it.slot))) continue;
      // One set can go; an exercise is only left with a single set when nothing bigger can give.
      const cut = 1;
      const spare = muscleTotal(days, m) - cut - floors[m];
      if (spare < 0) continue;
      if (isPull(it.slot) && totalFor(days, isPull) - cut < 0.9 * (totalFor(days, isPush) + coming)) continue;
      options.push({ it, cut, spare });
    }
    if (!options.length) {
      day.items = list;
      for (const [it, sets] of snapshot) it.sets = sets;
      return false;
    }
    const later = ({ it }) => Number(!TRIM_FIRST.includes(it.slot.muscle));
    options.sort((a, b) => (later(a) - later(b)) || (Number(a.it.slot.compound) - Number(b.it.slot.compound))
      || (Number(a.it.sets === 2) - Number(b.it.sets === 2)) || (b.spare - a.spare));
    const { it, cut } = options[0];
    it.sets -= cut;
    if (!it.sets) day.items = day.items.filter((x) => x !== it);
  }
  return true;
}

/** A way back to the current set counts, for changes that only work as a whole. */
function snapshotWeek(days) {
  const lists = days.map((day) => [day, day.items.slice()]);
  const sets = days.flatMap((day) => day.pool.map((it) => [it, it.sets, it.restSec]));
  return () => {
    for (const [day, items] of lists) day.items = items;
    for (const [it, n, rest] of sets) Object.assign(it, { sets: n, restSec: rest });
  };
}

/** Short sessions have no sets to spare, so a priority may also be bought with tighter rest. */
const SHORT_SESSION = 30;
const shorterRest = (it) => {
  if (!it.slot.mobility) it.restSec = Math.min(it.restSec, it.slot.compound ? 120 : 60);
};

function addPriority(days, prio, { minutes, experience, capacity, floors }) {
  const limit = minutes * 1.05;
  const left = { ...prio };
  const optionsFor = (accepts, want) => {
    const options = [];
    for (const day of days) {
      for (const it of day.pool) {
        const m = it.slot.muscle;
        if (it.slot.mobility || !accepts(it.slot) || (day.light && m !== 'core')) continue;
        const cap = isHeavyHinge(it.slot) ? HINGE_CAP[experience] || HINGE_CAP.some : PRIORITY_ITEM_CAP;
        const add = it.sets ? 1 : Math.max(1, Math.min(2, want));
        if (it.sets + add > cap) continue;
        if (!it.sets && day.items.filter((x) => x.slot.muscle === m && !x.slot.mobility).length >= capacity[m]) continue;
        options.push({ day, it, add });
      }
    }
    // Grow what is already there first, on the emptiest day, template slots before extras.
    return options.sort((a, b) => (Number(!a.it.sets) - Number(!b.it.sets)) || (Number(a.it.extra) - Number(b.it.extra))
      || (a.it.sets - b.it.sets) || (exactMinutes(a.day) - exactMinutes(b.day)));
  };
  const put = ({ day, it, add }) => {
    if (!it.sets) {
      day.items.push(it);
      day.items.sort((a, b) => day.pool.indexOf(a) - day.pool.indexOf(b));
    }
    it.sets += add;
  };
  /** Places one of the options, trimming other work when the day is full. */
  const place = (options, room) => {
    const free = options.find(({ day, it, add }) => exactMinutes(day) + add * setMinutes(it) <= limit + 1e-9);
    if (free) { put(free); return free; }
    // Cheapest first when time has to be taken from elsewhere.
    const cheapest = options.slice().sort((a, b) => a.add * setMinutes(a.it) - b.add * setMinutes(b.it));
    const trim = (option) => {
      const coming = isPush(option.it.slot) ? option.add : 0;
      return makeRoom(days, option.day, option.add * setMinutes(option.it), { prio, floors, limit, coming, ...room });
    };
    for (const option of cheapest) {
      if (trim(option)) { put(option); return option; }
    }
    if (minutes > SHORT_SESSION) return null;
    for (const option of cheapest) {
      const undo = snapshotWeek(days);
      [...option.day.items, option.it].forEach(shorterRest);
      const fits = exactMinutes(option.day) + option.add * setMinutes(option.it) <= limit + 1e-9;
      if (fits || trim(option)) { put(option); return option; }
      undo();
    }
    return null;
  };
  /** Adds pull sets until `coming` more push sets keep the week balanced. */
  const addPull = (coming) => {
    while (!balanced(days, coming)) {
      const short = Math.ceil(0.9 * (totalFor(days, isPush) + coming) - totalFor(days, isPull));
      // Never through a priority muscle's own slots: those sets would count as granted.
      if (!place(optionsFor((slot) => isPull(slot) && !prio[slot.muscle], short), { keepPull: true })) return false;
    }
    return true;
  };
  const addOne = (muscle) => {
    for (const option of optionsFor((slot) => slot.muscle === muscle, left[muscle])) {
      const undo = snapshotWeek(days);
      // Matching pull work comes first, so more push never tips the balance.
      if ((!isPush(option.it.slot) || addPull(option.add)) && place([option], {})) {
        left[muscle] -= option.add;
        return true;
      }
      undo();
    }
    return false;
  };
  const open = new Set(Object.keys(prio));
  while (open.size) {
    for (const muscle of [...open]) {
      if (left[muscle] <= 0 || !addOne(muscle)) open.delete(muscle);
    }
  }
}

export function cleanPriority(priority = {}) {
  const out = {};
  for (const m of MUSCLES) {
    const n = Math.min(MAX_PRIORITY_SETS, Math.round(Number(priority[m]) || 0));
    if (n > 0) out[m] = n;
  }
  return out;
}

export const emptyCustom = () => ({ swaps: {}, removed: [], sets: {}, added: {}, order: {} });

/** Re-applies the user's own edits and picks an exercise for every item. */
function applyCustom(days, custom, { gear, place, experience }) {
  const c = { ...emptyCustom(), ...custom };
  const used = [];
  for (const day of days) {
    // Heavy work first; the sort is stable, so the template order holds otherwise.
    day.items.sort((a, b) => Number(b.slot.compound) - Number(a.slot.compound));
    day.items = day.items.filter((it) => !c.removed.includes(it.key));
    const taken = [];
    for (const extra of c.added[day.tpl] || []) {
      const ex = exerciseById(extra.exId);
      if (!ex || day.items.some((it) => it.key === extra.key)) continue;
      day.items.push({ ...extra, slot: { ...extra.slot }, added: true });
    }
    for (const it of day.items) {
      if (c.sets[it.key] && !it.slot.mobility) it.sets = c.sets[it.key];
      if (c.swaps[it.key]) it.swaps = { ...c.swaps[it.key] };
    }
    // The user's own choices are placed first, so the rest works around them.
    const chosen = (it) => {
      const id = it.swaps?.[place] || (it.added ? it.exId : null);
      const ex = id && exerciseById(id);
      return ex && hasGear(ex, gear) ? ex.id : null;
    };
    for (const it of day.items) {
      const id = chosen(it);
      it.exId = id && !taken.includes(id) ? id : null;
      if (it.exId) taken.push(it.exId);
    }
    for (const it of [...day.items].sort((a, b) => Number(b.slot.compound) - Number(a.slot.compound))) {
      if (it.exId) continue;
      const ex = resolveExercise(it.slot, gear, {}, { exclude: taken, avoid: used, experience });
      it.exId = ex?.id || null;
      if (ex) taken.push(ex.id);
    }
    day.items = day.items.filter((it) => it.exId);
    const order = c.order[day.tpl];
    if (order) {
      const rank = (it) => (order.includes(it.key) ? order.indexOf(it.key) : order.length);
      day.items.sort((a, b) => rank(a) - rank(b));
    }
    used.push(...taken);
  }
}

export function buildProgram(profile, priority = {}, builtAt = new Date().toISOString(), custom = null) {
  const days = Math.min(7, Math.max(1, Math.round(profile.daysPerWeek) || 3));
  const minutes = profile.minutes || 60;
  const running = !!profile.equipment?.running;
  const experience = profile.experience || 'some';
  const place = primaryPlace(profile);
  const gear = gearForPlace(profile, place);
  const prio = cleanPriority(priority);
  const keys = splitFor(days, running);
  const templates = templateSlots(keys);
  const capacity = Object.fromEntries(MUSCLES.map((m) => [m, atLevel(candidatesFor({ muscle: m }, gear), MAX_LEVEL[experience] || 3).length]));

  const makeItem = (s, key, extra = false) => ({ key, slot: { ...s }, exId: null, sets: 0, ...repScheme(profile.goal, s.compound), extra });
  const build = () => keys.map((tpl, i) => {
    const light = tpl === 'run' || tpl === 'easy';
    const day = {
      id: `d${i + 1}-${tpl}`, tpl, name: T[tpl][0], focus: T[tpl][1], light, items: [],
      pool: [
        ...templates[i].map(({ slot: s, key }) => makeItem(s, key)),
        ...extrasFor(tpl).map((name, n) => makeItem(S[name], `${S[name].muscle}|${S[name].pattern}|${tpl}-x${n}`, true)),
      ],
    };
    if (tpl === 'run') day.run = { minutes: Math.max(15, Math.min(40, minutes - 25)), optional: false };
    if (tpl === 'easy') day.run = { minutes: Math.max(10, Math.min(30, minutes - 25)), optional: false, walk: true };
    return day;
  });

  const limits = { minutes, experience, capacity };
  const week = build();
  allocate(week, limits);
  const before = Object.fromEntries(MUSCLES.map((m) => [m, muscleTotal(week, m)]));
  const floors = Object.fromEntries(MUSCLES.map((m) => [m, Math.ceil(before[m] * 0.75)]));
  addPriority(week, prio, { ...limits, floors });
  const restShortened = week.some((d) => d.items.some((it) => !it.slot.mobility && it.restSec < repScheme(profile.goal, it.slot.compound).restSec));
  const after = Object.fromEntries(MUSCLES.map((m) => [m, muscleTotal(week, m)]));

  if (running && days >= 3 && !keys.includes('run')) {
    // Optional short finisher on two of the days.
    const preferred = week.filter((d) => /lower|legs|full/i.test(d.id));
    const picks = (preferred.length >= 2 ? preferred : week).slice(0, 2);
    for (const d of picks) d.run = { minutes: 10, optional: true };
  }

  for (const day of week) {
    delete day.pool;
    delete day.light;
    for (const it of day.items) delete it.extra;
  }
  applyCustom(week, custom, { gear, place, experience });

  return {
    builtAt,
    priority: prio,
    restShortened,
    priorityGranted: Object.fromEntries(Object.keys(prio).map((m) => [m, Math.max(0, after[m] - before[m])])),
    tradeoffs: MUSCLES.filter((m) => !prio[m] && after[m] < before[m]).map((m) => ({ muscle: m, from: before[m], to: after[m] })),
    nextIndex: 0,
    days: week,
  };
}

export function weeklySetsPerMuscle(program, { indirect = false } = {}) {
  const totals = Object.fromEntries(MUSCLES.map((m) => [m, 0]));
  for (const day of program.days) {
    for (const item of day.items) {
      if (item.slot.mobility) continue;
      totals[item.slot.muscle] += item.sets;
      if (indirect) for (const m of exerciseById(item.exId)?.secondary || []) totals[m] += item.sets * 0.5;
    }
  }
  return totals;
}

/** Weekly direct push and pull sets. */
export const pushPull = (program) => ({ push: totalFor(program.days, isPush), pull: totalFor(program.days, isPull) });

/** Weekly direct set band that suits the experience level. */
export const volumeBand = (experience, muscle) => {
  const base = (WEEKLY_BASE[experience] || WEEKLY_BASE.some) * MUSCLE_FACTOR[muscle];
  return [Math.max(2, Math.round(base * 0.7)), Math.round(base * 1.2)];
};

// ---------- Queue and sessions ----------

/** Keeps the place in the queue when the program is rebuilt. */
export const carryQueue = (old, next) => {
  next.nextIndex = old ? (old.nextIndex || 0) % next.days.length : 0;
  return next;
};

/** Moves the queue past a finished session, also when its day no longer exists. */
export function advanceQueue(program, dayId) {
  const index = program.days.findIndex((d) => d.id === dayId);
  program.nextIndex = ((index >= 0 ? index : program.nextIndex) + 1) % program.days.length;
}

/**
 * The exercises for one session at one place. Low readiness drops the last set of
 * isolation work; a slot with no unused exercise gives its sets to a sibling.
 */
export function planSession(day, profile, place, exState = {}, readiness = 'normal') {
  const gear = gearForPlace(profile, place);
  const plan = [];
  const used = [];
  day.items.forEach((item, itemIndex) => {
    const preferred = item.swaps?.[place] || item.exId;
    const sets = readiness === 'low' && !item.slot.compound && !item.slot.mobility ? Math.max(1, item.sets - 1) : item.sets;
    const ex = resolveExercise(item.slot, gear, exState, { preferred, exclude: used, experience: profile.experience });
    if (!ex) {
      const sibling = plan.find((p) => p.slot.muscle === item.slot.muscle);
      if (sibling) sibling.sets = Math.min(PRIORITY_ITEM_CAP, sibling.sets + sets);
      return;
    }
    used.push(ex.id);
    plan.push({ key: item.key, slot: item.slot, exId: ex.id, sets, repMin: item.repMin, repMax: item.repMax, restSec: item.restSec, itemIndex });
  });
  return plan;
}

/** A new item for a user-added exercise. */
export function customItem(ex, goal, key) {
  const s = { muscle: ex.muscle, pattern: ex.pattern, compound: ex.compound };
  return { key, slot: s, exId: ex.id, sets: ex.compound ? 3 : 2, ...repScheme(goal, ex.compound) };
}

/** Gives items saved before 1.2 the identity keys that edits and swaps hang on. */
export function assignKeys(program) {
  const tplOf = (day) => day.tpl || String(day.id).replace(/^d\d+-/, '');
  const known = program.days.every((d) => T[tplOf(d)]);
  const templates = known ? templateSlots(program.days.map(tplOf)) : [];
  let spare = 0;
  program.days.forEach((day, i) => {
    day.tpl = tplOf(day);
    const open = (templates[i] || []).slice();
    for (const item of day.items) {
      if (item.key) continue;
      const at = open.findIndex((t) => t.slot.muscle === item.slot.muscle && t.slot.pattern === item.slot.pattern);
      item.key = at >= 0 ? open.splice(at, 1)[0].key : `${item.slot.muscle}|${item.slot.pattern}|old-${spare++}`;
    }
  });
  return program;
}

