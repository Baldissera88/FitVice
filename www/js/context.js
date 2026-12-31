// Values derived from the state that several screens need.

import { sortedWeights, isoDate, addDays, estimateTimeline, toDate } from './nutrition.js';
import { targetsFor } from './review.js';

export const latestWeight = (state) => sortedWeights(state.weights).at(-1)?.kg ?? null;

export const dailyTargets = (state) => targetsFor(state);

export const finished = (state) => state.sessions.filter((s) => s.finishedAt);
export const activeSession = (state) => state.sessions.find((s) => !s.finishedAt) || null;

/** Sessions finished since Monday. */
export function doneThisWeek(state) {
  const today = isoDate();
  const monday = addDays(today, -((toDate(today).getDay() + 6) % 7));
  return finished(state).filter((s) => isoDate(new Date(s.startedAt)) >= monday).length;
}

/** Average protein over the logged days of the last week, or null. */
export function proteinAverage(state) {
  const today = isoDate();
  const logged = [1, 2, 3, 4, 5, 6, 7].map((n) => state.food.days[addDays(today, -n)]?.proteinG).filter((g) => g > 0);
  return logged.length >= 3 ? logged.reduce((a, b) => a + b, 0) / logged.length : null;
}

export const timeline = (state) => {
  const t = dailyTargets(state);
  return estimateTimeline(state.profile, state.weights, state.sessions, {
    proteinAvg: proteinAverage(state), proteinTarget: t.proteinG, targetKcal: t.kcal, floorKcal: t.floor,
  });
};

export async function logWeight(ctx, kg, date = isoDate()) {
  ctx.state.weights = sortedWeights(ctx.state.weights.filter((w) => w.date !== date).concat({ date, kg }));
  await ctx.save();
}
