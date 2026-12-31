// Reproductions from the pre-release review.

import test from 'node:test';
import assert from 'node:assert/strict';
import { applyResult, nextTarget, exerciseById, plates } from '../www/js/program.js';
import { addDays, targets, estimateTimeline, recompVerdict } from '../www/js/nutrition.js';
import { targetsFor, weeklyReview } from '../www/js/review.js';
import { defaultState } from '../www/js/store.js';
import { exportCsv } from '../www/js/backup.js';

const TODAY = '2026-12-31';
const EATS_LESS = /spis (ca\. \d+ kcal |lidt )?mindre|skær/i;

/** 60 days of weigh-ins ending today (`slope` kg lost per week) with complete food days. */
function history(profile, kg, kcal, slope = 0) {
  const s = defaultState();
  s.profile = {
    equipment: { gym: true }, homeItems: {}, experience: 'some', minutes: 60, daysPerWeek: 3, ...profile,
  };
  for (let i = 0; i < 60; i++) {
    const date = addDays(TODAY, i - 59);
    s.weights.push({ date, kg: +(kg + (slope * (59 - i)) / 7).toFixed(2) });
    s.food.days[date] = { kcal, proteinG: 120, complete: true };
    if (i % 2) s.sessions.push({ id: `s${i}`, startedAt: `${date}T10:00:00`, finishedAt: `${date}T11:00:00`, sets: [], plan: [] });
  }
  return s;
}

const BLOCKED = {
  'minor': [{ sex: 'm', birthYear: 2010, heightCm: 175 }, 65],
  'underweight': [{ sex: 'f', birthYear: 1995, heightCm: 170 }, 45],
};

test('review 1: no deficit rule holds with a learnt expenditure', () => {
  for (const [name, [who, kg]] of Object.entries(BLOCKED)) {
    for (const goal of ['recomp', 'fatloss', 'muscle', 'health']) {
      const s = history({ ...who, goal }, kg, 1300);
      const t = targetsFor(s, TODAY);
      assert.ok(t.kcal >= t.formulaTdee, `${name} ${goal}: ${t.kcal} < ${t.formulaTdee}`);
      assert.ok(t.tdee >= t.formulaTdee);
      const direct = targets(s.profile, kg, 2026, { kcal: 1300, basedOnDays: 28 });
      assert.ok(direct.kcal >= direct.formulaTdee, `${name} ${goal} targets()`);
    }
  }
});

test('review 4: falling weight under the no deficit rule says eat more, everywhere', () => {
  for (const [name, [who, kg]] of Object.entries(BLOCKED)) {
    for (const goal of ['recomp', 'fatloss', 'muscle', 'health']) {
      for (const targetWeightKg of [null, kg - 3, kg + 8]) {
        const s = history({ ...who, goal, targetWeightKg }, kg, 1500, 0.7);
        const id = `${name} ${goal} ${targetWeightKg}`;
        const verdict = weeklyReview(s, TODAY).verdict;
        assert.equal(verdict.status, 'eat-more', id);
        const line = estimateTimeline(s.profile, s.weights, s.sessions, { today: TODAY });
        assert.match(line.advice, /kcal mere/, id);
        assert.ok(!['on', 'fast', 'reached'].includes(line.status), `${id}: ${line.status}`);
      }
    }
    // Also when training is missing and there is no waist measurement.
    assert.equal(recompVerdict({ weightRate: -0.3, adherence: 0.2, noDeficit: true }).status, 'eat-more', name);
  }
});

test('review 2: nothing advises eating below the calorie floor', () => {
  const small = { sex: 'f', birthYear: 1975, heightCm: 160 };
  for (const goal of ['recomp', 'fatloss', 'muscle']) {
    for (const slope of [0, -0.3]) {
      const s = history({ ...small, goal, targetWeightKg: goal === 'muscle' ? 70 : 58 }, 65, 1200, slope);
      const t = targetsFor(s, TODAY);
      if (t.kcal - t.floor >= 150) continue;
      const verdict = weeklyReview(s, TODAY).verdict;
      const line = estimateTimeline(s.profile, s.weights, s.sessions, { today: TODAY, targetKcal: t.kcal, floorKcal: t.floor });
      for (const text of [verdict.headline, verdict.action, line.message, line.advice]) assert.doesNotMatch(text, EATS_LESS, `${goal} ${slope}`);
    }
  }
  // The reviewer's case: at the floor the advice is movement, and says why.
  const s = history({ ...small, goal: 'fatloss', targetWeightKg: 58 }, 65, 1200);
  assert.equal(targetsFor(s, TODAY).kcal, 1200);
  const verdict = weeklyReview(s, TODAY).verdict;
  assert.match(verdict.action, /skridt/);
  assert.match(verdict.action, /minimum.*1200|1200.*minimum/);
  assert.match(estimateTimeline(s.profile, s.weights, s.sessions, { today: TODAY }).advice, /skridt/);
});

const item = { sets: 4, repMin: 6, repMax: 10, slot: { compound: true } };
const lift = (pairs) => pairs.map(([kg, reps]) => ({ done: true, kg, reps }));
const after = (pairs, state = applyResult({}, 'back-squat', lift([[100, 8], [100, 8], [100, 8], [100, 8]]), item, { date: '2026-12-20' })) => (
  nextTarget('back-squat', applyResult(state, 'back-squat', lift(pairs), item, { date: '2026-12-24' }), item, { today: '2026-12-27' }));

test('review 3: the working weight, not the heaviest set, moves the target', () => {
  assert.equal(after([[100, 8], [100, 8], [100, 8], [130, 1]]).kg, 100);
  const mixed = after([[120, 10], [60, 10], [60, 10], [60, 10]]);
  assert.equal(mixed.kg, 65);
  // A light back-off set is not a miss and does not stop a raise.
  assert.equal(after([[100, 10], [100, 10], [100, 10], [60, 4]]).kg, 105); // squat steps are 5 kg
  // Tie: the prescribed weight wins, else the lower one.
  assert.equal(after([[100, 8], [100, 8], [110, 8], [110, 8]]).kg, 100);
  assert.equal(after([[80, 8], [80, 8], [90, 8], [90, 8]]).kg, 80);
});

/** Repeats sessions that hit the top of the prescribed range until the weight moves. */
function climb(exId, start, settings, sessions = 4, over = {}) {
  const it = { sets: 3, repMin: 10, repMax: 15, slot: {} };
  let state = {};
  const out = [];
  let kg = start;
  let reps = it.repMax;
  for (let i = 0; i < sessions; i++) {
    state = applyResult(state, exId, lift([[kg, reps], [kg, reps], [kg, reps]]), it, { date: addDays('2026-11-01', i * 3), settings, ...over });
    const next = nextTarget(exId, state, it, { today: addDays('2026-11-01', i * 3 + 3), settings });
    out.push(next);
    kg = next.kg;
    reps = next.kind === 'up' ? it.repMax : next.repMax;
  }
  return out;
}

test('review 5: raises and deloads stay inside the window', () => {
  const raise = (start, set) => climb('bench-press', start, { plates: set }, 1)[0].kg;
  // At most 10 %, or else the single smallest step when that is within 20 %.
  assert.equal(raise(40, [25, 20, 15, 10, 5, 2.5, 1.25]), 42.5);
  assert.equal(raise(60, [15, 10]), 70);
  assert.equal(raise(40, [15, 10]), 40);
  assert.equal(raise(60, [20]), 60);
  // No loadable weight in the window: more reps first, then the step.
  for (const [exId, from, to] of [['db-lateral-raise', 4, 6], ['kb-press', 12, 16]]) {
    const steps = climb(exId, from, {}, 3);
    assert.deepEqual(steps.map((t) => [t.kg, t.repMax]), [[from, 17], [from, 19], [to, 15]], exId);
    assert.match(steps[0].reason, /17/);
  }
  // A jump far beyond that is never made.
  assert.deepEqual(climb('bench-press', 60, { plates: [20] }, 4).map((t) => t.kg), [60, 60, 60, 60]);
  // Deloads land at or above 80 %.
  for (const [exId, kg, settings] of [['bench-press', 60, { plates: [20] }], ['bench-press', 60, { plates: [15, 10] }],
    ['db-lateral-raise', 6, {}], ['kb-press', 16, {}], ['bench-press', 100, {}]]) {
    const it = { sets: 3, repMin: 8, repMax: 12, slot: {} };
    let state = {};
    for (const day of ['2026-11-01', '2026-11-04']) {
      state = applyResult(state, exId, lift([[kg, 3], [kg, 3], [kg, 3]]), it, { date: day, settings });
    }
    const next = nextTarget(exId, state, it, { today: '2026-11-07', settings });
    assert.ok(next.kg >= kg * 0.8 - 1e-9 && next.kg <= kg, `${exId} ${kg} -> ${next.kg}`);
  }
  assert.ok(exerciseById('kb-press'));
});

test('review 6: a cancelled share is not a finished export', async () => {
  const share = async () => { throw new Error('Share canceled'); };
  globalThis.window = { Capacitor: { isNativePlatform: () => true, Plugins: { Filesystem: { writeFile: async () => ({ uri: 'file:///x' }) }, Share: { share } } } };
  try {
    await assert.rejects(exportCsv(defaultState()), /canceled/);
  } finally {
    delete globalThis.window;
  }
});

test('review 9: adaptive expenditure uses a recent, clean window', async () => {
  const { adaptiveExpenditure } = await import('../www/js/nutrition.js');
  const run = (weights, days) => adaptiveExpenditure(weights, days, { today: TODAY, formulaTdee: 2600 });
  const day = (n) => addDays(TODAY, -n);
  const weights = Array.from({ length: 56 }, (_, i) => ({ date: day(55 - i), kg: 85 }));
  const days = (n, kcal, from = 0) => Object.fromEntries(Array.from({ length: n }, (_, i) => [day(i + from), { kcal, complete: true }]));
  // Old logs do not widen how far the estimate may move.
  assert.equal(run(weights, days(30, 1500)).kcal, run(weights, { ...days(30, 1500), [day(360)]: { kcal: 2500, complete: true } }).kcal);
  // Half-logged days are not days of little food.
  const half = Object.fromEntries(Array.from({ length: 56 }, (_, i) => [day(i), { kcal: i % 3 ? 2600 : 1300, complete: true }]));
  assert.equal(run(weights, half).kcal, 2600);
  // A sudden 2 kg drop is water.
  const water = weights.map((w, i) => ({ ...w, kg: i >= 45 ? 83 : 85 }));
  assert.equal(run(water, days(56, 2600)).kcal, 2600);
});

test('review 11: no harder ladder step above the lifter level, no band at a full gym', async () => {
  const { buildProgram, EXERCISES } = await import('../www/js/program.js');
  const it = { sets: 3, repMin: 8, repMax: 12, slot: {} };
  let state = {};
  for (const date of ['2026-12-01', '2026-12-04']) {
    state = applyResult(state, 'single-leg-rdl', lift([[0, 17], [0, 17], [0, 17]]), it, { date, experience: 'new' });
  }
  assert.ok(!nextTarget('single-leg-rdl', state, it, { today: '2026-12-07', experience: 'new' }).promote);
  assert.ok(nextTarget('single-leg-rdl', state, it, { today: '2026-12-07', experience: 'trained' }).kind !== 'first');
  const band = new Set(EXERCISES.filter((e) => e.needs.includes('bands')).map((e) => e.id));
  for (const experience of ['new', 'some', 'trained']) {
    for (const daysPerWeek of [1, 2, 3, 4, 5, 6]) {
      for (const minutes of [30, 60, 90]) {
        const p = buildProgram({ equipment: { gym: true }, homeItems: {}, experience, daysPerWeek, minutes, goal: 'recomp' });
        for (const d of p.days) for (const x of d.items) assert.ok(!band.has(x.exId), `${experience} ${daysPerWeek} ${minutes}: ${x.exId}`);
      }
    }
  }
});

test('a raise from the empty bar finds the next plates', () => {
  assert.equal(climb('barbell-curl', 20, {}, 1)[0].kg, 22.5);
});
