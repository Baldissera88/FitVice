import test from 'node:test';
import assert from 'node:assert/strict';
import {
  EXERCISES, MUSCLES, buildProgram, resolveExercise, nextTarget, applyResult, weeklySetsPerMuscle,
  estimateMinutes, gearForPlace, enabledPlaces, hasGear, exerciseById, alternatives,
} from '../www/js/program.js';
import {
  targets, estimateTimeline, activityFactor, epley, strengthTrend, addDays, movingAverage, weightTrend,
} from '../www/js/nutrition.js';
import { parseAnalysis, buildRequest, errorMessage } from '../www/js/coach.js';

const HOME = { dumbbells: true, barbell: false, bench: false, pullupBar: false, bands: false, kettlebell: false };
const profile = (over = {}) => ({
  name: 'Test', sex: 'm', birthYear: 1985, heightCm: 182, goal: 'recomp', experience: 'some', daysPerWeek: 3,
  minutes: 60, equipment: { gym: true }, homeItems: {}, targetWeightKg: null, ...over,
});

const EQUIPMENT = [];
for (let mask = 0; mask < 16; mask++) {
  EQUIPMENT.push({ gym: !!(mask & 1), homeGear: !!(mask & 2), bodyweight: !!(mask & 4), running: !!(mask & 8) });
}
const HOME_SETS = [{}, HOME, { bands: true }, { barbell: true, bench: true }, { kettlebell: true, pullupBar: true }];

test('library is large, unique and complete', () => {
  assert.ok(EXERCISES.length >= 70);
  assert.equal(new Set(EXERCISES.map((e) => e.id)).size, EXERCISES.length);
  for (const e of EXERCISES) {
    assert.ok(MUSCLES.includes(e.muscle), e.id);
    assert.ok(e.cue.length > 10, e.id);
    if (e.harder) assert.ok(exerciseById(e.harder), e.id);
  }
  for (const m of MUSCLES) assert.ok(EXERCISES.some((e) => e.muscle === m && !e.needs.length && !e.mobility), m);
});

test('every days, equipment and length combination gives a usable program', () => {
  for (let days = 1; days <= 7; days++) {
    for (const equipment of EQUIPMENT) {
      for (const homeItems of equipment.homeGear ? HOME_SETS : [{}]) {
        for (const minutes of [30, 45, 60, 75, 90]) {
          for (const experience of ['new', 'trained']) {
            const p = profile({ daysPerWeek: days, equipment, homeItems, minutes, experience });
            const program = buildProgram(p, {});
            const where = `${days}d ${minutes}m ${experience} ${JSON.stringify(equipment)} ${JSON.stringify(homeItems)}`;
            assert.equal(program.days.length, days, where);
            for (const day of program.days) {
              assert.ok(day.items.length > 0, where);
              assert.ok(estimateMinutes(day) <= minutes * 1.1, `${where} ${day.name} ${estimateMinutes(day)}`);
              for (const place of enabledPlaces(p)) {
                const gear = gearForPlace(p, place);
                for (const item of day.items) {
                  const ex = resolveExercise(item.slot, gear, {}, { preferred: item.exId });
                  assert.ok(ex && hasGear(ex, gear), `${where} ${place} ${item.slot.muscle}`);
                }
              }
              const primary = gearForPlace(p, enabledPlaces(p)[0]);
              for (const item of day.items) assert.ok(hasGear(exerciseById(item.exId), primary), where);
              assert.equal(new Set(day.items.map((i) => i.exId)).size <= day.items.length, true);
            }
          }
        }
      }
    }
  }
});

test('running adds a finisher or a run day', () => {
  const three = buildProgram(profile({ equipment: { gym: true, running: true } }));
  assert.ok(three.days.some((d) => d.run?.optional));
  const five = buildProgram(profile({ daysPerWeek: 5, equipment: { gym: true, running: true } }));
  assert.equal(five.days.filter((d) => d.run && !d.run.optional).length, 1);
});

test('priority adds sets, at most four a week', () => {
  for (let days = 1; days <= 7; days++) {
    for (const minutes of [30, 60, 90]) {
      for (const muscle of MUSCLES) {
        const p = profile({ daysPerWeek: days, minutes });
        const before = weeklySetsPerMuscle(buildProgram(p))[muscle];
        const program = buildProgram(p, { [muscle]: 9 });
        const after = weeklySetsPerMuscle(program)[muscle];
        const where = `${days}d ${minutes}m ${muscle}: ${before} -> ${after}`;
        // A full week with short sessions may have nothing to give; the app says how much it got.
        assert.ok(after >= before && after <= before + 4, where);
        assert.equal(program.priorityGranted[muscle], after - before, where);
        if (minutes >= 60 && days >= 2) assert.ok(after > before, where);
        assert.equal(program.priority[muscle], 4);
        for (const day of program.days) assert.ok(estimateMinutes(day) <= minutes * 1.1);
      }
    }
  }
});

test('the same slot resolves per place and can be swapped', () => {
  const slot = { muscle: 'chest', pattern: 'push-h', compound: true };
  assert.equal(resolveExercise(slot, gearForPlace(profile(), 'gym'), {}).id, 'bench-press');
  assert.equal(resolveExercise(slot, ['dumbbells'], {}).id, 'floor-press');
  assert.equal(resolveExercise(slot, [], {}).id, 'push-up');
  assert.ok(alternatives(slot, [], 'push-up').every((e) => e.muscle === 'chest' && !e.needs.length));
});

const item = { slot: { muscle: 'chest', pattern: 'push-h', compound: true }, sets: 3, repMin: 6, repMax: 10, restSec: 150 };
const sets = (kg, ...reps) => reps.map((r) => ({ kg, reps: r, done: true }));

test('progression goes up when every set reaches the top', () => {
  assert.equal(nextTarget('bench-press', {}, item).kind, 'first');
  assert.match(nextTarget('bench-press', {}, item).text, /2 i reserve/);
  let state = applyResult({}, 'bench-press', sets(60, 10, 10, 10), item);
  assert.equal(state['bench-press'].kg, 62.5);
  assert.equal(nextTarget('bench-press', state, item).kind, 'up');
  state = applyResult(state, 'bench-press', sets(62.5, 8, 8, 7), item);
  assert.equal(nextTarget('bench-press', state, item).kg, 62.5);
  assert.equal(applyResult({}, 'back-squat', sets(100, 10, 10, 10), item)['back-squat'].kg, 105);
  assert.equal(applyResult({}, 'db-bench-press', sets(10, 10, 10, 10), item)['db-bench-press'].kg, 12);
  // 8 to 10 kg is a 25 % jump: more reps first.
  const light = applyResult({}, 'db-bench-press', sets(8, 10, 10, 10), item);
  assert.deepEqual([light['db-bench-press'].kg, nextTarget('db-bench-press', light, item).repMax], [8, 12]);
  // Fewer sets than planned is not a success.
  assert.equal(applyResult({}, 'bench-press', sets(60, 10), item)['bench-press'].kg, 60);
});

test('two misses in a row deload by 10 %', () => {
  let state = applyResult({}, 'bench-press', sets(100, 5, 5, 4), item);
  assert.equal(state['bench-press'].kg, 100);
  assert.equal(state['bench-press'].failStreak, 1);
  state = applyResult(state, 'bench-press', sets(100, 5, 4, 4), item);
  assert.equal(state['bench-press'].kg, 90);
  assert.equal(state['bench-press'].failStreak, 0);
  assert.equal(nextTarget('bench-press', state, item).kind, 'deload');
});

test('bodyweight adds reps and then suggests a harder variation', () => {
  let state = applyResult({}, 'push-up', sets(0, 9, 8, 8), item);
  assert.equal(nextTarget('push-up', state, item).reps, 9);
  state = applyResult(state, 'push-up', sets(0, 15, 15, 15), item);
  assert.equal(nextTarget('push-up', state, item).kind, 'up');
  state = applyResult(state, 'push-up', sets(0, 15, 15, 15), item);
  const next = nextTarget('push-up', state, item);
  assert.equal(next.kind, 'harder');
  assert.equal(next.harderId, 'decline-push-up');
});

test('timed and loaded carries use seconds', () => {
  const carry = { slot: { muscle: 'core', pattern: 'carry', compound: true }, sets: 2, repMin: 6, repMax: 10, restSec: 90 };
  assert.match(nextTarget('farmer-walk', {}, carry).text, /sekunder/);
  const state = applyResult({}, 'farmer-walk', sets(20, 60, 60), carry);
  assert.match(nextTarget('farmer-walk', state, carry).text, /sekunder/);
});

test('nutrition targets and floors', () => {
  const t = targets(profile(), 85, 2026);
  assert.equal(t.proteinG, 155);
  assert.equal(t.floorUsed, false);
  assert.equal(t.bmr, Math.round(850 + 1137.5 - 205 + 5));
  assert.ok(Math.abs(activityFactor(7) - 1.7) < 1e-9);
  assert.equal(activityFactor(10), 1.75);
  const small = profile({ sex: 'f', heightCm: 150, birthYear: 1950, goal: 'fatloss', daysPerWeek: 1 });
  const low = targets(small, 46, 2026);
  assert.equal(low.kcal, 1200);
  assert.ok(low.floorUsed);
  assert.equal(targets({ ...small, sex: 'm' }, 46, 2026).kcal, 1500);
});

const weighIns = (start, perWeek, weeks) => Array.from({ length: weeks * 2 + 1 }, (_, i) => ({
  date: addDays('2026-10-01', Math.round(i * 3.5)), kg: start + (perWeek * i) / 2,
}));

test('timeline dates are ordered and status follows the trend', () => {
  const p = profile({ targetWeightKg: 80 });
  const first = estimateTimeline(p, [{ date: '2026-12-01', kg: 90 }], [], { today: '2026-12-01' });
  assert.ok(first.earliest < first.latest);
  assert.equal(first.trendDate, null);
  const on = estimateTimeline(p, weighIns(90, -0.3, 5), [], { today: '2026-11-05' });
  assert.equal(on.status, 'on');
  assert.ok(on.earliest < on.latest && on.trendDate > '2026-11-05');
  assert.equal(estimateTimeline(p, weighIns(90, -1.2, 5), [], { today: '2026-11-05' }).status, 'fast');
  const flat = estimateTimeline(p, weighIns(90, 0, 5), [], { today: '2026-11-05' });
  assert.equal(flat.status, 'behind');
  assert.equal(flat.trendDate, null);
  assert.equal(estimateTimeline(p, weighIns(80, 0, 1), [], { today: '2026-11-05' }).status, 'reached');
  const thin = estimateTimeline(profile({ targetWeightKg: 50 }), [{ date: '2026-12-01', kg: 70 }], [], { today: '2026-12-01' });
  assert.equal(thin.warning, 'underweight');
  assert.equal(thin.earliest, null);
  assert.equal(estimateTimeline(profile(), [], []).hasTarget, false);
});

test('weight maths and strength trend', () => {
  const trend5 = weightTrend(weighIns(90, -0.5, 5), { today: '2026-11-05' });
  assert.ok(Math.abs(trend5.rate + 0.5) < 0.05, String(trend5.rate));
  assert.equal(trend5.confidence, 'ok');
  assert.equal(movingAverage(weighIns(90, 0, 4)).at(-1).kg, 90);
  assert.equal(Math.round(epley(100, 6)), 120);
  const session = (day, kg) => ({ startedAt: `2026-12-0${day}T10:00:00Z`, finishedAt: 'x', sets: [{ exId: 'bench-press', kg, reps: 6, done: true }] });
  const trend = strengthTrend([session(1, 60), session(5, 70)], () => true);
  assert.deepEqual(trend.points.map((x) => Math.round(x.kg)), [72, 84]);
});

const GOOD = { summary: 'Fint udgangspunkt.', strengths: ['Ben'], focus: [{ muscle: 'back', reason: 'r' }, { muscle: 'neck', reason: 'x' }], posture: [], bodyFatRange: { low: 18, high: 22 }, changeSinceLast: null, actions: ['a', 'b', 'c'] };

test('parseAnalysis handles fenced, noisy and invalid input', () => {
  const fenced = parseAnalysis('```json\n' + JSON.stringify(GOOD) + '\n```');
  assert.deepEqual(fenced.focus, [{ muscle: 'back', reason: 'r' }]);
  assert.equal(parseAnalysis(`Her er svaret: ${JSON.stringify(GOOD)} God træning!`).summary, GOOD.summary);
  const many = parseAnalysis(JSON.stringify({ summary: 's', focus: MUSCLES.map((muscle) => ({ muscle })), bodyFatRange: { low: 'a' }, actions: 'no' }));
  assert.equal(many.focus.length, 4);
  assert.equal(many.bodyFatRange, null);
  assert.deepEqual(many.actions, []);
  for (const bad of ['', 'ingen json', '{"summary": ', '{"focus": []}', '[1,2]']) assert.throws(() => parseAnalysis(bad), /kunne ikke læses/);
});

test('buildRequest sends labelled images and the profile', () => {
  const req = buildRequest({
    profile: profile(), checkin: { date: '2026-12-01', weightKg: 85 }, images: [{ pose: 'front', base64: 'AAA' }],
    weights: [{ date: '2026-11-20', kg: 86 }], adherence: 2.5, settings: { apiKey: 'k', model: '' },
  });
  assert.equal(req.body.model, 'claude-sonnet-5-6');
  assert.equal(req.headers['anthropic-dangerous-direct-browser-access'], 'true');
  const content = req.body.messages[0].content;
  assert.equal(content[0].text, 'Billede: Forfra');
  assert.equal(content[1].source.media_type, 'image/jpeg');
  assert.match(content[2].text, /86 kg/);
  assert.ok(!JSON.stringify(req.body).includes('Test'));
  assert.match(errorMessage(401), /nøglen/);
  assert.match(errorMessage(429), /senere/);
});
