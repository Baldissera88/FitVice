// The numbers behind the weekly review. Pure: no DOM, no storage.

import { MUSCLES, exerciseById, weeklySetsPerMuscle, workSets } from './program.js';
import {
  addDays, daysBetween, isoDate, weightTrend, waistRate, strengthChange, recompVerdict, noDeficitReason,
  targets, adaptiveExpenditure, sortedWeights,
} from './nutrition.js';

const dayOf = (session) => isoDate(new Date(session.startedAt));
const newestKg = (state) => sortedWeights(state.weights).at(-1)?.kg ?? 75;

/** Daily energy and protein targets, using learnt expenditure when there is enough data. */
export function targetsFor(state, today = isoDate()) {
  const year = Number(today.slice(0, 4));
  const kg = newestKg(state);
  const formula = targets(state.profile, kg, year);
  const learnt = adaptiveExpenditure(state.weights, state.food.days, { today, formulaTdee: formula.formulaTdee });
  return targets(state.profile, kg, year, learnt);
}

/** True once there is a week of training or weigh-ins to look back on. */
export function hasFullWeek(state, today = isoDate()) {
  const dates = [...(state.weights || []).map((w) => w.date), ...state.sessions.filter((s) => s.finishedAt).map(dayOf)];
  return dates.some((d) => daysBetween(d, today) >= 7);
}

/** Everything the review screen shows, for the seven days ending today. */
export function weeklyReview(state, today = isoDate()) {
  const from = addDays(today, -6);
  const inWeek = (date) => date >= from && date <= today;
  const finished = state.sessions.filter((s) => s.finishedAt);
  const week = finished.filter((s) => inWeek(dayOf(s)));
  const planned = state.profile.daysPerWeek;

  const done = Object.fromEntries(MUSCLES.map((m) => [m, 0]));
  const indirect = { ...done };
  for (const session of week) {
    for (const set of workSets(session.sets)) {
      const ex = exerciseById(set.exId);
      if (!ex) continue;
      done[ex.muscle] += 1;
      for (const m of ex.secondary) indirect[m] += 0.5;
    }
  }
  const plan = state.program ? weeklySetsPerMuscle(state.program) : done;
  const muscles = MUSCLES.map((muscle) => ({ muscle, done: done[muscle], indirect: indirect[muscle], planned: plan[muscle] }))
    .filter((m) => m.planned || m.done);

  const trend = weightTrend(state.weights, { today });
  const waist = (state.measures || []).filter((m) => m.date <= today).sort((a, b) => a.date.localeCompare(b.date));
  const protein = Array.from({ length: 7 }, (_, i) => state.food.days[addDays(today, -i - 1)]?.proteinG).filter((g) => g > 0);
  const proteinAvg = protein.length >= 3 ? Math.round(protein.reduce((a, b) => a + b, 0) / protein.length) : null;
  const target = targetsFor(state, today);
  const first = finished.map(dayOf).sort()[0];
  const age = first ? daysBetween(first, today) + 1 : 0;
  const span = Math.min(28, age);
  const adherence = age >= 14 && planned
    ? Math.min(1, finished.filter((s) => { const d = daysBetween(dayOf(s), today); return d >= 0 && d < span; }).length / ((span / 7) * planned))
    : null;

  const changes = [];
  for (const [exId, entry] of Object.entries(state.exState)) {
    if (entry.last && inWeek(entry.last) && entry.reason && (entry.kind !== 'same' || entry.held)) {
      changes.push(`${exerciseById(exId)?.name}: ${entry.reason}`);
    }
  }
  for (const c of state.changeLog || []) if (inWeek(c.date)) changes.push(c.text);

  const review = {
    from, to: today,
    sessionsDone: week.length, sessionsPlanned: planned,
    muscles,
    strengthChangePct: strengthChange(state.sessions, today),
    weightRate: trend.confidence === 'ok' ? trend.rate : null,
    trendKg: trend.latest,
    waistCm: waist.at(-1)?.waistCm ?? null,
    waistRatePer4w: waistRate(state.measures, today),
    proteinAvg, proteinTarget: target.proteinG, targetKcal: target.kcal, floorKcal: target.floor,
    changes,
  };
  review.verdict = recompVerdict({
    ...review, adherence, goal: state.profile.goal,
    noDeficit: !!noDeficitReason(state.profile, newestKg(state), Number(today.slice(0, 4))),
  });
  return review;
}
