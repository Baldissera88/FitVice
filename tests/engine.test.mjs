// Audit reproductions, the program grid and the 1.2 engine functions.

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  EXERCISES, MUSCLES, MAJOR_MUSCLES, MAX_LEVEL, buildProgram, weeklySetsPerMuscle, estimateMinutes, gearForPlace,
  enabledPlaces, hasGear, exerciseById, pushPull, applyResult, nextTarget, planSession, carryQueue, advanceQueue,
  emptyCustom, customItem, plates, warmupRamp, roundToLoadable, plausible, rebuildExState, records, beatsRecord,
} from '../www/js/program.js';
import {
  targets, weightTrend, trendSeries, isOutlier, adaptiveExpenditure, waistRate, recompVerdict, estimateTimeline,
  strengthChange, addDays,
} from '../www/js/nutrition.js';
import { weeklyReview } from '../www/js/review.js';
import { parseAnalysis, buildRequest, canApply } from '../www/js/coach.js';
import { migrate, STATE_VERSION } from '../www/js/store.js';
import { validate, newProfile } from '../www/js/fields.js';
import { addItem, removeItem, moveItem, changeSets, swapItem, resetDay } from '../www/js/edits.js';
import { milestones } from '../www/js/nutrition.js';
import { buildCsv } from '../www/js/backup.js';

const profile = (over = {}) => ({
  name: 'Test', sex: 'm', birthYear: 1985, heightCm: 182, goal: 'recomp', experience: 'some', daysPerWeek: 3,
  minutes: 60, equipment: { gym: true }, homeItems: {}, targetWeightKg: null, ...over,
});
const home = (items, over = {}) => profile({ equipment: { homeGear: true }, homeItems: items, ...over });
const GEAR = {
  gym: profile().equipment && {},
  dumbbells: { equipment: { homeGear: true }, homeItems: { dumbbells: true } },
  bands: { equipment: { homeGear: true }, homeItems: { bands: true } },
  barbell: { equipment: { homeGear: true }, homeItems: { barbell: true, bench: true } },
  kettlebell: { equipment: { homeGear: true }, homeItems: { kettlebell: true, pullupBar: true } },
  home: { equipment: { homeGear: true }, homeItems: { dumbbells: true, barbell: true, bench: true, pullupBar: true, bands: true, kettlebell: true } },
  bodyweight: { equipment: { bodyweight: true } },
};

const item = { slot: { muscle: 'chest', pattern: 'push-h', compound: true }, sets: 3, repMin: 6, repMax: 10, restSec: 150 };
const legs = { ...item, slot: { muscle: 'quads', pattern: 'squat', compound: true } };
const sets = (kg, ...reps) => reps.map((r) => ({ kg, reps: r, done: true }));
const floorOf = (n) => Math.ceil(n * 0.75);
const isLight = (day) => /-(run|easy)$/.test(day.id);

function checkProgram(p, program, where) {
  const gear = gearForPlace(p, enabledPlaces(p)[0]);
  const used = weeklySetsPerMuscle(program);
  for (const day of program.days) {
    const ids = day.items.map((i) => i.exId);
    assert.equal(new Set(ids).size, ids.length, `duplicate: ${where} ${day.name} ${ids}`);
    assert.ok(estimateMinutes(day) <= p.minutes * 1.05 + 0.5, `too long: ${where} ${day.name} ${estimateMinutes(day)}`);
    for (const it of day.items) {
      const ex = exerciseById(it.exId);
      assert.ok(hasGear(ex, gear), `gear: ${where} ${ex.id}`);
      if (it.slot.mobility) continue;
      const spare = EXERCISES.filter((e) => e.muscle === ex.muscle && !e.mobility && hasGear(e, gear) && !ids.includes(e.id));
      if (!ex.needs.length) {
        const loaded = spare.filter((e) => e.needs.length && e.level <= MAX_LEVEL[p.experience] && (it.slot.compound ? e.compound : e.muscle !== 'core' || !e.compound));
        assert.deepEqual(loaded.map((e) => e.id), [], `bodyweight despite gear: ${where} ${ex.id}`);
      }
      if (ex.level > MAX_LEVEL[p.experience]) {
        assert.deepEqual(spare.filter((e) => e.level <= MAX_LEVEL[p.experience]).map((e) => e.id), [], `level: ${where} ${ex.id}`);
      }
    }
  }
  return used;
}

test('grid: every profile keeps the program invariants', () => {
  // Per session length: how many asked-for +3 priorities got at least one and at least two sets.
  const granted = {};
  for (const [gearName, gear] of Object.entries(GEAR)) {
    for (let days = 1; days <= 7; days++) {
      for (const experience of ['new', 'some', 'trained']) {
        for (const minutes of [30, 45, 60, 90]) {
          const goal = ['recomp', 'fatloss', 'muscle', 'health'][(days + minutes) % 4];
          const p = profile({ ...gear, daysPerWeek: days, experience, minutes, goal });
          const where = `${gearName} ${days}d ${experience} ${minutes}m ${goal}`;
          const plain = buildProgram(p);
          const base = checkProgram(p, plain, where);
          if (days >= 2) {
            for (const m of MAJOR_MUSCLES) assert.ok(base[m] > 0, `zero ${m}: ${where}`);
          }
          const { push, pull } = pushPull(plain);
          assert.ok(pull >= 0.9 * push, `pull ${pull} < push ${push}: ${where}`);
          for (const m of MUSCLES) {
            const own = plain.days.flatMap((d) => d.items).filter((i) => i.slot.muscle === m && !i.slot.mobility);
            const compound = own.filter((i) => i.slot.compound).map((i) => i.sets);
            const isolation = own.filter((i) => !i.slot.compound).map((i) => i.sets);
            if (compound.length && isolation.length) {
              assert.ok(Math.min(...compound) >= Math.max(...isolation), `isolation over compound for ${m}: ${where}`);
            }
          }
          // With six or more days the weekly volume ceiling wins over filling the hour.
          if (minutes === 60 && gearName === 'gym' && days <= 5) {
            for (const day of plain.days.filter((d) => !isLight(d))) {
              assert.ok(estimateMinutes(day) >= 50 && estimateMinutes(day) <= 63, `window: ${where} ${day.name} ${estimateMinutes(day)}`);
            }
          }
          const priority = [{ chest: 3, back: 2, glutes: 2, biceps: 2 }, { back: 3, shoulders: 2 }, { quads: 4, triceps: 4 }][(days + minutes) % 3];
          const focused = buildProgram(p, priority);
          const now = checkProgram(p, focused, `${where} priority`);
          for (const m of MUSCLES) {
            assert.ok(now[m] >= floorOf(base[m]), `floor ${m} ${base[m]} -> ${now[m]}: ${where}`);
            if (base[m] > 0) assert.ok(now[m] > 0, `lost ${m}: ${where}`);
          }
          for (const [m, extra] of Object.entries(focused.priorityGranted)) assert.equal(now[m] - base[m], extra, where);
          for (const t of focused.tradeoffs) assert.ok(t.from === base[t.muscle] && t.to === now[t.muscle] && t.to < t.from, where);
          const balance = (program) => {
            const sums = pushPull(program);
            assert.ok(sums.pull >= 0.9 * sums.push, `pull ${sums.pull} < 90 % of push ${sums.push}: ${where}`);
          };
          balance(focused);
          for (const m of MUSCLES) {
            const one = buildProgram(p, { [m]: 3 });
            balance(one);
            const tally = (granted[minutes] ??= { all: 0, one: 0, two: 0 });
            tally.all += 1;
            tally.one += one.priorityGranted[m] >= 1;
            tally.two += one.priorityGranted[m] >= 2;
          }
        }
      }
    }
  }
  for (const [minutes, t] of Object.entries(granted)) {
    const [share, got] = minutes < 45 ? [t.one / t.all, 'at least +1'] : [t.two / t.all, 'at least +2'];
    assert.ok(share >= 0.85, `${minutes} min: ${got} in only ${Math.round(share * 100)} %`);
  }
});

test('audit 1: a priority never strips other muscles', () => {
  for (const [minutes, priority] of [[45, { chest: 3, back: 2, glutes: 2, biceps: 2 }], [30, { back: 3, shoulders: 2 }]]) {
    const before = weeklySetsPerMuscle(buildProgram(profile({ minutes })));
    const after = weeklySetsPerMuscle(buildProgram(profile({ minutes }), priority));
    for (const m of MUSCLES) assert.ok(after[m] >= floorOf(before[m]), `${m}: ${before[m]} -> ${after[m]}`);
  }
});

test('audit 3: owned gear beats variety', () => {
  for (const items of [{ dumbbells: true }, { barbell: true }, { kettlebell: true }]) {
    const program = buildProgram(home(items));
    for (const day of program.days) {
      const loaded = day.items.filter((i) => exerciseById(i.exId).needs.length).length;
      assert.ok(loaded >= 3, `${JSON.stringify(items)} ${day.name}: ${day.items.map((i) => i.exId)}`);
    }
  }
});

test('audit 4: a finished ladder step is promoted and timed holds do not dead-end', () => {
  let state = applyResult({}, 'push-up', sets(0, 15, 15, 15), item);
  state = applyResult(state, 'push-up', sets(0, 15, 15, 15), item);
  assert.equal(state['push-up'].promote, true);
  const next = nextTarget('push-up', state, item);
  assert.equal(next.harderId, 'decline-push-up');
  assert.match(next.reason, /to pas i træk/);
  assert.equal(exerciseById('decline-push-up').easier, 'push-up');
  let plank = applyResult({}, 'plank', sets(0, 40, 40), { ...item, sets: 2 });
  assert.equal(nextTarget('plank', plank, { ...item, sets: 2 }).reps, 45);
  plank = applyResult(applyResult(plank, 'plank', sets(0, 60, 60), { ...item, sets: 2 }), 'plank', sets(0, 60, 60), { ...item, sets: 2 });
  assert.equal(nextTarget('plank', plank, { ...item, sets: 2 }).harderId, 'hollow-hold');
});

test('audit 5: warm-ups and a tired last set are not failures', () => {
  const warm = [{ kg: 20, reps: 5, done: true, type: 'warmup' }, ...sets(60, 8, 8, 8)];
  let state = applyResult({}, 'bench-press', warm, item);
  state = applyResult(state, 'bench-press', warm, item);
  assert.equal(state['bench-press'].kg, 60);
  assert.equal(state['bench-press'].failStreak, 0);
  state = {};
  for (let week = 0; week < 8; week++) state = applyResult(state, 'bench-press', sets(60, 8, 7, 5), item);
  assert.equal(state['bench-press'].kg, 60);
});

test('effort, readiness and early stops steer the load', () => {
  const run = (list, opts, prev = {}) => applyResult(prev, 'bench-press', list, item, opts)['bench-press'];
  assert.equal(run(sets(60, 9, 9, 9), { effort: 'easy' }).kg, 62.5);
  assert.equal(run(sets(60, 9, 9, 9), { effort: 'right' }).kg, 60);
  const held = run(sets(60, 10, 10, 10), { effort: 'hard' });
  assert.equal(held.kg, 60);
  assert.equal(run(sets(60, 10, 10, 10), { effort: 'hard' }, { 'bench-press': held }).kg, 62.5);
  assert.equal(run(sets(100, 5, 5, 4), { effort: 'hard' }).kg, 90);
  const before = run(sets(100, 8, 8, 8), {});
  const tired = run(sets(100, 4, 3, 3), { readiness: 'low' }, { 'bench-press': before });
  assert.equal(tired.kg, 100);
  assert.equal(tired.failStreak, 0);
  assert.equal(run(sets(100, 8), {}).failStreak, 0);
  assert.equal(run(sets(100, 10, 10, 10), { step: 1.25 }).kg, 102.5, 'rounded to what the plates allow');
});

test('a break lowers the suggestion and says why', () => {
  const state = applyResult({}, 'bench-press', sets(100, 8, 8, 8), item, { date: '2026-11-01' });
  assert.equal(nextTarget('bench-press', state, item, { today: '2026-11-08' }).kg, 100);
  const two = nextTarget('bench-press', state, item, { today: '2026-11-16' });
  assert.equal(two.kg, 90);
  assert.match(two.reason, /15 dage/);
  assert.equal(nextTarget('bench-press', state, item, { today: '2026-12-01' }).kg, 80);
  for (const id of ['bench-press', 'push-up', 'plank']) {
    const next = nextTarget(id, applyResult({}, id, sets(40, 8, 8, 8), item), item);
    assert.ok(next.reason.length > 10 && next.repMin && next.repMax, id);
  }
});

test('plates, rounding, warm-ups and typos', () => {
  assert.deepEqual(plates(60).perSide, [20]);
  assert.deepEqual(plates(102.5).perSide, [25, 15, 1.25]);
  assert.equal(plates(61, 20, [20, 10]).exact, false);
  assert.equal(roundToLoadable(61, exerciseById('bench-press')), 60);
  assert.equal(roundToLoadable(10, exerciseById('bench-press')), 20);
  assert.equal(roundToLoadable(33, exerciseById('bench-press'), { barKg: 15, plates: [10, 5] }), 35);
  assert.equal(roundToLoadable(15, exerciseById('db-curl'), { dumbbellStep: 2.5 }), 15);
  assert.deepEqual(warmupRamp(100, exerciseById('back-squat')), [{ kg: 50, reps: 8 }, { kg: 70, reps: 5 }, { kg: 85, reps: 2 }]);
  assert.equal(warmupRamp(20, exerciseById('db-curl')).length, 1);
  assert.deepEqual(warmupRamp(0, exerciseById('push-up')), []);
  const log = [{ startedAt: '2026-12-01T10:00:00Z', finishedAt: 'x', sets: [{ exId: 'bench-press', kg: 60, reps: 8, done: true }] }];
  assert.equal(plausible('bench-press', 70, 8, log).ok, true);
  assert.equal(plausible('bench-press', 600, 8, log).suggestion, 60);
  assert.equal(plausible('bench-press', 6000, 8, log).ok, false);
  assert.equal(plausible('bench-press', 600, 8, []).ok, false);
  assert.equal(plausible('bench-press', 60, 800, log).field, 'reps');
});

test('audit 2: editing or deleting a session repairs progression and records', () => {
  const session = (id, date, kg) => ({
    id, startedAt: `${date}T10:00:00Z`, finishedAt: 'x', plan: [{ ...item, exId: 'bench-press' }],
    sets: sets(kg, 8, 8, 8).map((s) => ({ ...s, i: 0, exId: 'bench-press' })),
  });
  const log = [session('b', '2026-12-05', 600), session('a', '2026-12-01', 60)];
  assert.equal(rebuildExState(log)['bench-press'].kg, 600);
  assert.equal(records(log)['bench-press'].heaviest.kg, 600);
  const fixed = log.filter((s) => s.id !== 'b');
  assert.equal(rebuildExState(fixed)['bench-press'].kg, 60);
  assert.equal(records(fixed)['bench-press'].heaviest.kg, 60);
  const record = records(fixed)['bench-press'];
  const bench = exerciseById('bench-press');
  assert.ok(beatsRecord(record, bench, { kg: 62.5, reps: 6, done: true }));
  assert.ok(beatsRecord(record, bench, { kg: 60, reps: 9, done: true }));
  assert.ok(!beatsRecord(record, bench, { kg: 60, reps: 8, done: true }));
  assert.ok(!beatsRecord(record, bench, { kg: 80, reps: 8, done: true, type: 'warmup' }));
  assert.ok(!beatsRecord(undefined, bench, { kg: 80, reps: 8, done: true }));
});

test('audit 6 and 7: no forgotten muscles and the time is used', () => {
  for (const over of [{ minutes: 30, experience: 'new' }, { minutes: 45 }, { daysPerWeek: 6, experience: 'trained' }]) {
    const used = weeklySetsPerMuscle(buildProgram(profile(over)));
    for (const m of MAJOR_MUSCLES) assert.ok(used[m] > 0, `${m} ${JSON.stringify(over)}`);
  }
  for (const experience of ['new', 'some', 'trained']) {
    for (const day of buildProgram(profile({ experience })).days) assert.ok(estimateMinutes(day) >= 50, `${experience} ${estimateMinutes(day)}`);
  }
  const { push, pull } = pushPull(buildProgram(profile()));
  assert.ok(pull >= 0.9 * push);
  const day = { items: [{ sets: 3, restSec: 150, slot: {} }] };
  assert.equal(estimateMinutes(day), Math.round(5 + (3 * 190) / 60));
  const program = buildProgram(profile());
  const direct = weeklySetsPerMuscle(program);
  const all = weeklySetsPerMuscle(program, { indirect: true });
  assert.ok(all.triceps > direct.triceps && all.biceps > direct.biceps);
});

test('audit 8: beginners start on stable, simple movements', () => {
  const bodyweight = buildProgram(profile({ experience: 'new', equipment: { bodyweight: true }, minutes: 45 }));
  const ids = bodyweight.days.flatMap((d) => d.items.map((i) => i.exId));
  for (const id of ['nordic-curl', 'archer-push-up', 'elevated-pike-push-up', 'pistol-squat']) assert.ok(!ids.includes(id), id);
  const gym = buildProgram(profile({ experience: 'new' }));
  const items = gym.days.flatMap((d) => d.items);
  assert.ok(!items.some((i) => ['back-squat', 'deadlift'].includes(i.exId)));
  for (const i of items) if (i.slot.compound && i.slot.pattern === 'hinge' && i.slot.muscle === 'hamstrings') assert.ok(i.sets <= 2);
});

test('audit 9: swaps and edits survive rebuilds and the queue keeps its place', () => {
  const first = buildProgram(profile());
  const target = first.days[0].items[0];
  const custom = emptyCustom();
  custom.swaps[target.key] = { gym: 'hack-squat' };
  custom.sets[target.key] = 2;
  custom.removed.push(first.days[0].items[1].key);
  custom.added.fullA = [customItem(exerciseById('face-pull'), 'recomp', 'add-1')];
  custom.order.fullA = ['add-1'];
  for (const priority of [{}, { back: 2 }]) {
    const day = buildProgram(profile(), priority, undefined, custom).days[0];
    assert.equal(day.items[0].exId, 'face-pull');
    const squat = day.items.find((i) => i.key === target.key);
    assert.equal(squat.exId, 'hack-squat');
    assert.equal(squat.sets, 2);
    assert.ok(!day.items.some((i) => i.key === first.days[0].items[1].key));
  }
  const four = carryQueue({ ...first, nextIndex: 2 }, buildProgram(profile({ daysPerWeek: 4 }), {}, undefined, custom));
  assert.equal(four.nextIndex, 2);
  assert.equal(carryQueue(four, buildProgram(profile())).nextIndex, 2);
  const program = { nextIndex: 1, days: first.days };
  advanceQueue(program, 'd9-gone');
  assert.equal(program.nextIndex, 2);
});

test('audit 16: no exercise twice in a day, also at a poorer place', () => {
  const kettlebell = buildProgram(home({ kettlebell: true }, { daysPerWeek: 5, minutes: 45, experience: 'new' }));
  for (const day of kettlebell.days) assert.equal(new Set(day.items.map((i) => i.exId)).size, day.items.length, day.name);
  const p = profile({ daysPerWeek: 6, equipment: { gym: true, bodyweight: true } });
  for (const day of buildProgram(p).days) {
    const plan = planSession(day, p, 'bodyweight');
    assert.equal(new Set(plan.map((e) => e.exId)).size, plan.length, day.name);
  }
  const day = buildProgram(p).days[0];
  const tired = planSession(day, p, 'gym', {}, 'low');
  assert.ok(tired.reduce((n, e) => n + e.sets, 0) < day.items.reduce((n, i) => n + i.sets, 0));
});

test('audit 10: protein, minors and lean users', () => {
  assert.equal(targets(profile({ sex: 'f', heightCm: 165, goal: 'fatloss' }), 140, 2026).proteinG, 145);
  assert.ok(targets(profile({ heightCm: 178 }), 130, 2026).proteinG <= 155);
  assert.ok(targets(profile({ heightCm: 215, goal: 'fatloss' }), 160, 2026).proteinG <= 220);
  for (const [p, kg] of [[profile({ birthYear: 2010, goal: 'fatloss' }), 70], [profile({ goal: 'fatloss' }), 60]]) {
    const t = targets(p, kg, 2026);
    assert.ok(t.kcal >= t.tdee - 10 && t.note, `${t.kcal} ${t.tdee}`);
  }
  const year = new Date().getFullYear();
  assert.ok(validate({ ...newProfile(), birthYear: year - 13 }, ['birthYear']));
  assert.equal(validate({ ...newProfile(), birthYear: year - 16 }, ['birthYear']), null);
});

const TODAY = '2026-12-01';
const series = (n, step, fn) => Array.from({ length: n }, (_, i) => ({ date: addDays(TODAY, -(n - 1 - i) * step), kg: fn(i, (n - 1 - i) * step) }));
const NOISE = [0.3, -0.4, 0.1, 0.5, -0.2, -0.3, 0.2, -0.1, 0.4, -0.5, 0.1, -0.2];

test('audit 12: outliers are caught and old data is not current', () => {
  const steady = series(12, 3, () => 85);
  assert.ok(isOutlier(steady, TODAY, 180));
  assert.ok(isOutlier(steady, TODAY, 35));
  assert.ok(!isOutlier(steady, TODAY, 86));
  assert.ok(isOutlier([{ date: TODAY, kg: 85 }], TODAY, 120), 'also against the only entry');
  assert.ok(!isOutlier([], TODAY, 120));
  const old = steady.map((w) => ({ ...w, date: addDays(w.date, -365) }));
  assert.equal(weightTrend(old, { today: TODAY }).reason, 'stale');
  assert.equal(estimateTimeline(profile({ targetWeightKg: 80 }), old, [], { today: TODAY }).status, null);
  const typo = steady.concat({ date: addDays(TODAY, 1), kg: 35 });
  assert.notEqual(estimateTimeline(profile({ targetWeightKg: 80 }), typo, [], { today: addDays(TODAY, 1) }).status, 'reached');
});

test('audit 13: a few weigh-ins give no eating advice', () => {
  const few = [{ date: '2026-11-08', kg: 90 }, { date: '2026-11-16', kg: 90.4 }, { date: TODAY, kg: 90.1 }];
  assert.equal(weightTrend(few, { today: TODAY }).confidence, 'low');
  const line = estimateTimeline(profile({ targetWeightKg: 80 }), few, [], { today: TODAY });
  assert.equal(line.status, null);
  assert.doesNotMatch(line.advice, /kcal/);
  assert.match(line.advice, /for få vejninger/);
  const noisy = series(10, 3, (i) => 90 + (i % 2 ? 1.5 : -1.5));
  assert.equal(weightTrend(noisy, { today: TODAY }).reason, 'noisy');
});

test('the trend smooths gaps and reads the true rate', () => {
  const falling = series(14, 3, (i, ago) => 85 + ago * 0.05 + NOISE[i % NOISE.length] * 0.5);
  const trend = weightTrend(falling, { today: TODAY });
  assert.equal(trend.confidence, 'ok');
  assert.ok(Math.abs(trend.rate + 0.35) < 0.15, String(trend.rate));
  const gap = trendSeries([{ date: '2026-01-01', kg: 90 }, { date: '2026-03-01', kg: 80 }]);
  assert.ok(Math.abs(gap.at(-1).kg - 80) < 0.3);
});

test('adaptive expenditure needs complete days and moves slowly', () => {
  const weights = series(14, 3, (i, ago) => 85 + ago * 0.05);
  const days = (n, kcal, complete = true) => Object.fromEntries(Array.from({ length: n }, (_, i) => [addDays(TODAY, -i), { kcal, proteinG: 150, complete }]));
  assert.equal(adaptiveExpenditure(weights, days(9, 2300), { today: TODAY }).kcal, null);
  assert.equal(adaptiveExpenditure(weights, days(20, 2300, false), { today: TODAY }).kcal, null);
  const learnt = adaptiveExpenditure(weights, days(20, 2300), { today: TODAY });
  assert.ok(Math.abs(learnt.kcal - 2685) <= 30, String(learnt.kcal));
  assert.equal(learnt.basedOnDays, 20);
  assert.equal(adaptiveExpenditure(weights, days(12, 4000), { today: TODAY, formulaTdee: 2600 }).kcal, 2860);
  assert.equal(adaptiveExpenditure(weights.slice(-3), days(20, 2300), { today: TODAY }).kcal, null);
  const t = targets(profile(), 85, 2026, learnt);
  assert.equal(t.source, 'adaptive');
  assert.equal(t.basedOnDays, 20);
  assert.equal(targets(profile(), 85, 2026).source, 'formula');
});

test('recomposition verdicts', () => {
  const v = (over) => recompVerdict({ weightRate: 0, waistRatePer4w: 0, strengthChangePct: 0, adherence: 1, goal: 'recomp', targetKcal: 2200, floorKcal: 1500, ...over }).status;
  assert.equal(v({ waistRatePer4w: -1 }), 'on-track');
  assert.equal(v({ strengthChangePct: 3 }), 'on-track');
  assert.equal(v({ waistRatePer4w: 1 }), 'eat-less');
  assert.equal(v({ weightRate: -0.7, strengthChangePct: -8 }), 'eat-more');
  assert.equal(v({ adherence: 0.3 }), 'train-more');
  assert.equal(v({ weightRate: null, waistRatePer4w: null }), 'need-data');
  assert.equal(v({ weightRate: null, waistRatePer4w: 1 }), 'need-data');
  assert.equal(v({ waistRatePer4w: 1, noDeficit: true }), 'on-track');
  assert.equal(v({ goal: 'muscle', weightRate: 0 }), 'eat-more');
  assert.equal(v({ goal: 'fatloss', weightRate: 0 }), 'eat-less');
  const waist = (...list) => waistRate(list.map(([date, waistCm]) => ({ date, waistCm })), TODAY);
  assert.ok(Math.abs(waist(['2026-11-03', 92], ['2026-11-17', 91.5], [TODAY, 91]) + 1) < 0.01);
  // Two readings, or three within three weeks, are not enough to advise on.
  assert.equal(waist(['2026-11-03', 92], [TODAY, 91]), null);
  assert.equal(waist(['2026-11-15', 92], ['2026-11-22', 91.5], [TODAY, 91]), null);
});

const V1 = {
  v: 1,
  profile: profile({ equipment: { gym: true, homeGear: false, bodyweight: false, running: false } }),
  weights: [{ date: '2026-11-01', kg: 88 }, { date: '2026-11-20', kg: 87 }],
  program: {
    builtAt: '2026-11-01T10:00:00Z', priority: { back: 2 }, nextIndex: 1,
    days: ['fullA', 'fullB'].map((tpl, i) => ({
      id: `d${i + 1}-${tpl}`, name: tpl, focus: 'x',
      items: [
        { ...item, slot: { muscle: 'chest', pattern: 'push-h', compound: true }, exId: 'bench-press', swaps: i ? undefined : { gym: 'db-bench-press' } },
        { ...item, slot: { muscle: 'back', pattern: 'pull-h', compound: true }, exId: 'barbell-row' },
      ],
    })),
  },
  sessions: [{
    id: 's1', dayId: 'd1-fullA', dayName: 'A', startedAt: '2026-11-20T17:00:00Z', finishedAt: '2026-11-20T18:00:00Z', place: 'gym',
    plan: [{ ...item, exId: 'bench-press' }], sets: sets(60, 8, 8, 8).map((s) => ({ ...s, i: 0, exId: 'bench-press', rpe: null })),
  }],
  exState: { 'bench-press': { kg: 60, failStreak: 0, lastTopHit: false, deloaded: false, reps: null } },
  checkins: [{ id: 'c1', date: '2026-11-01', photoIds: { front: 'c1-front' }, analysis: { summary: 'Gammel', focus: [{ muscle: 'back' }], bodyFatRange: { low: 20, high: 22 } } }],
  food: { days: { '2026-11-19': { proteinG: 150, kcal: 2200 } } },
  settings: { apiKey: 'k', model: 'm', theme: 'dark', photoConsent: true },
};

test('a version 1 state migrates without loss', () => {
  const s = migrate(structuredClone(V1));
  assert.equal(STATE_VERSION, 2);
  assert.equal(s.v, 2);
  assert.deepEqual(s.weights, V1.weights);
  assert.equal(s.sessions[0].sets.length, 3);
  assert.equal(s.exState['bench-press'].kg, 60);
  assert.equal(s.exState['bench-press'].last, '2026-11-20');
  assert.deepEqual(s.food.days, V1.food.days);
  assert.deepEqual(s.food.meals, []);
  assert.deepEqual(s.measures, []);
  assert.equal(s.settings.theme, 'dark');
  assert.equal(s.settings.barKg, 20);
  assert.equal(s.program.nextIndex, 1);
  const [first] = s.program.days[0].items;
  assert.equal(first.key, 'chest|push-h|1');
  assert.deepEqual(s.custom.swaps[first.key], { gym: 'db-bench-press' });
  assert.equal(s.program.days[1].items[0].key, 'chest|push-h|2');
  assert.equal(s.checkins[0].analysis.summary, 'Gammel');
  assert.equal(s.checkins[0].analysis.confidence, 'medium');
  // The swap is still there after the program is rebuilt.
  const rebuilt = buildProgram(s.profile, {}, undefined, s.custom);
  assert.ok(rebuilt.days.flatMap((d) => d.items).some((i) => i.key === first.key && i.exId === 'db-bench-press'));
  assert.deepEqual(migrate(structuredClone(s)), s, 'migrating twice changes nothing');
});

test('weekly review adds up the week', () => {
  const s = migrate(structuredClone(V1));
  const review = weeklyReview(s, '2026-11-22');
  assert.equal(review.sessionsDone, 1);
  assert.equal(review.sessionsPlanned, 3);
  const chest = review.muscles.find((m) => m.muscle === 'chest');
  assert.equal(chest.done, 3);
  assert.equal(review.muscles.find((m) => m.muscle === 'triceps')?.indirect ?? 1.5, 1.5);
  assert.ok(review.verdict.headline && review.verdict.action);
  s.exState['bench-press'] = { ...s.exState['bench-press'], last: '2026-11-20', kind: 'up', reason: 'Op.' };
  assert.deepEqual(weeklyReview(s, '2026-11-22').changes, ['Bænkpres: Op.']);
  assert.equal(strengthChange(s.sessions, '2026-11-22'), null);
});

test('photo analysis compares and holds back when unsure', () => {
  const answer = {
    summary: 's', focus: [{ muscle: 'back' }], bodyFatRange: { low: 20, high: 21 }, confidence: 'low',
    changes: [{ area: 'Skuldre', verdict: 'slightly-better', note: 'n' }, { area: 'Mave', verdict: 'amazing' }],
    photoQuality: { ok: false, issues: ['Mørkt'] },
  };
  const a = parseAnalysis(JSON.stringify(answer));
  assert.deepEqual(a.changes.map((c) => c.verdict), ['slightly-better', 'cannot-tell']);
  assert.ok(a.bodyFatRange.high - a.bodyFatRange.low >= 5);
  assert.equal(canApply(a), false);
  assert.equal(canApply(parseAnalysis('{"summary":"gammelt svar"}')), true);
  assert.deepEqual(parseAnalysis(JSON.stringify(a)), a);
  const req = buildRequest({
    profile: profile(), checkin: { date: '2026-12-01' }, images: [{ pose: 'front', base64: 'NEW' }],
    previous: { date: '2026-11-01', images: [{ pose: 'front', base64: 'OLD' }, { pose: 'back', base64: 'B' }] },
    settings: { apiKey: 'k' },
  });
  const content = req.body.messages[0].content;
  assert.equal(content[0].text, 'Tidligere (2026-11-01): Forfra');
  assert.equal(content[1].source.data, 'OLD');
  assert.equal(content[2].text, 'Nu (2026-12-01): Forfra');
  assert.equal(content.filter((c) => c.type === 'image').length, 2);
});

test('program edits can be rebuilt and reset', () => {
  const p = profile();
  const program = buildProgram(p);
  const custom = emptyCustom();
  const day = program.days[0];
  const original = day.items.map((i) => [i.exId, i.sets]);
  removeItem(custom, day, day.items[1]);
  addItem(custom, day, 'face-pull', p.goal, 'x');
  moveItem(custom, day, day.items.at(-1), -1);
  changeSets(custom, day.items[0], 1);
  swapItem(program, custom, day, day.items[0], 'hack-squat', 'gym');
  const shape = (d) => d.items.map((i) => [i.exId, i.sets]);
  assert.deepEqual(shape(buildProgram(p, {}, undefined, custom).days[0]), shape(day));
  resetDay(p, program, custom, 0);
  assert.deepEqual(shape(program.days[0]), original);
  assert.deepEqual(custom, emptyCustom());
});

test('milestones step towards the target and date only real progress', () => {
  const list = milestones({ start: 90, current: 87.5, target: 83, perWeek: -0.5, today: TODAY });
  assert.deepEqual(list.map((m) => [m.value, m.done]), [[88, true], [86, false], [84, false]]);
  assert.equal(list[1].date, addDays(TODAY, 21));
  assert.equal(milestones({ start: 90, current: 90, target: 87, perWeek: 0.2 })[0].date, null);
  assert.equal(milestones({ start: 92, current: 92 })[0].value, 90);
});

test('CSV export is Danish-spreadsheet friendly and defuses formulas', () => {
  const s = migrate(structuredClone(V1));
  s.sessions[0].dayName = '=1+1';
  s.sessions[0].sets[0].kg = 62.5;
  const lines = buildCsv(s).split('\r\n');
  assert.match(lines[0], /^\ufeffdato;pas;sted/);
  assert.equal(lines[1], "2026-11-20;'=1+1;Fitnesscenter;Bænkpres;1;arbejde;62,5;8");
});
