// Energy, protein, strength and timeline maths. Pure: no DOM, no storage.

const DAY_MS = 86400000;

export const toDate = (iso) => new Date(`${iso.slice(0, 10)}T12:00:00`);
export function isoDate(date = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}`;
}
export const addDays = (iso, days) => isoDate(new Date(toDate(iso).getTime() + days * DAY_MS));
export const daysBetween = (a, b) => Math.round((toDate(b) - toDate(a)) / DAY_MS);

export const sortedWeights = (weights = []) => weights.slice().sort((a, b) => a.date.localeCompare(b.date));

export function bmr({ sex, birthYear, heightCm }, kg, year = new Date().getFullYear()) {
  const age = Math.max(14, year - birthYear);
  return 10 * kg + 6.25 * heightCm - 5 * age + (sex === 'f' ? -161 : 5);
}

export const activityFactor = (daysPerWeek) => Math.min(1.75, 1.35 + 0.05 * (daysPerWeek || 0));

export const GOAL_ADJUST = { recomp: -0.08, fatloss: -0.2, muscle: 0.08, health: 0 };
export const PROTEIN_PER_KG = { recomp: 1.8, fatloss: 2.0, muscle: 1.8, health: 1.4 };
export const calorieFloor = (sex) => (sex === 'f' ? 1200 : 1500);

export function targets(profile, kg, year = new Date().getFullYear()) {
  const base = bmr(profile, kg, year);
  const tdee = base * activityFactor(profile.daysPerWeek);
  const raw = tdee * (1 + (GOAL_ADJUST[profile.goal] ?? 0));
  const floor = calorieFloor(profile.sex);
  const floorUsed = raw < floor;
  return {
    bmr: Math.round(base),
    tdee: Math.round(tdee / 10) * 10,
    kcal: Math.round(Math.max(raw, floor) / 10) * 10,
    floor,
    floorUsed,
    proteinG: Math.round((kg * (PROTEIN_PER_KG[profile.goal] ?? 1.6)) / 5) * 5,
  };
}

/** 7-entry moving average, one point per weigh-in. */
export function movingAverage(weights, size = 7) {
  const list = sortedWeights(weights);
  return list.map((w, i) => {
    const window = list.slice(Math.max(0, i - size + 1), i + 1);
    return { date: w.date, kg: window.reduce((s, x) => s + x.kg, 0) / window.length };
  });
}

/** Least-squares slope in kg per week over the last `span` days, or null. */
export function weightTrend(weights, span = 42) {
  const list = sortedWeights(weights);
  if (list.length < 3) return null;
  const last = list[list.length - 1].date;
  const recent = list.filter((w) => daysBetween(w.date, last) <= span);
  if (recent.length < 3 || daysBetween(recent[0].date, last) < 20) return null;
  const xs = recent.map((w) => daysBetween(recent[0].date, w.date));
  const mx = xs.reduce((s, x) => s + x, 0) / xs.length;
  const my = recent.reduce((s, w) => s + w.kg, 0) / recent.length;
  let num = 0;
  let den = 0;
  xs.forEach((x, i) => { num += (x - mx) * (recent[i].kg - my); den += (x - mx) ** 2; });
  return den ? (num / den) * 7 : null;
}

/** Weekly rate of body-weight change as a fraction, [slow, fast]. */
export function safeRate(goal, direction) {
  if (direction === 'up') return [0.001, 0.0025];
  if (goal === 'recomp' || goal === 'health') return [0.0025, 0.005];
  return [0.005, 0.0075];
}

/** Average completed sessions per week over the last four weeks, or null if too new. */
export function sessionsPerWeek(sessions, today, since) {
  const done = (sessions || []).filter((s) => s.finishedAt);
  const dates = done.map((s) => isoDate(new Date(s.startedAt)));
  if (since) dates.push(since);
  if (!dates.length) return null;
  const first = dates.reduce((a, b) => (a < b ? a : b));
  const age = daysBetween(first, today) + 1;
  if (age < 7) return null;
  const span = Math.min(28, age);
  const count = done.filter((s) => {
    const d = daysBetween(isoDate(new Date(s.startedAt)), today);
    return d >= 0 && d < span;
  }).length;
  return (count / span) * 7;
}

const fmt = (n, digits = 1) => n.toFixed(digits).replace('.', ',');

/**
 * Honest date range for the target weight, plus the single most useful change.
 * opts: { today, proteinAvg, proteinTarget }
 */
export function estimateTimeline(profile, weights, sessions, opts = {}) {
  const today = opts.today || isoDate();
  const list = sortedWeights(weights);
  const current = list.length ? list[list.length - 1].kg : null;
  const target = profile.targetWeightKg || null;
  const perWeek = sessionsPerWeek(sessions, today, list[0]?.date);
  const out = {
    hasTarget: !!target, current, target, direction: 'hold',
    rateMin: null, rateMax: null, earliest: null, latest: null,
    trendRate: weightTrend(list), trendDate: null, status: null,
    sessionsPerWeek: perWeek, warning: null, message: '', advice: '',
  };

  const habitAdvice = () => {
    if (perWeek !== null && perWeek < profile.daysPerWeek * 0.8) {
      return `Vigtigst lige nu: få trænet. Du har i snit ${fmt(perWeek)} pas om ugen mod planlagt ${profile.daysPerWeek}. Skru hellere ned for antal dage i Program, hvis det passer bedre.`;
    }
    if (opts.proteinAvg != null && opts.proteinTarget && opts.proteinAvg < opts.proteinTarget * 0.9) {
      return `Vigtigst lige nu: mere protein. Du ligger på ca. ${Math.round(opts.proteinAvg)} g om dagen mod målet ${opts.proteinTarget} g.`;
    }
    return '';
  };

  if (!target || current === null) {
    out.message = 'Uden målvægt måler vi fremskridt på billeder, styrke og hvordan tøjet sidder.';
    out.advice = habitAdvice() || 'Bliv ved med pas, protein og et billed-tjek hver 3.–4. uge.';
    return out;
  }

  const bmi = target / (profile.heightCm / 100) ** 2;
  if (bmi < 18.5) {
    out.warning = 'underweight';
    out.message = `En målvægt på ${fmt(target)} kg ligger under normalområdet for din højde (BMI ${fmt(bmi)}). Der beregnes ingen dato.`;
    out.advice = 'Vælg en højere målvægt i Indstillinger, eller tal med din læge først.';
    return out;
  }

  const start = list[0].kg;
  const sign = Math.sign(target - start) || Math.sign(target - current);
  out.direction = sign < 0 ? 'down' : sign > 0 ? 'up' : 'hold';
  const remaining = (target - current) * sign;
  if (out.direction === 'hold' || remaining <= 0.3) {
    out.status = 'reached';
    out.message = `Du har nået målvægten på ${fmt(target)} kg.`;
    out.advice = 'Sæt et nyt mål, eller skift til vedligehold med fokus på styrke.';
    return out;
  }

  const [slow, fast] = safeRate(profile.goal, out.direction);
  out.rateMin = current * slow;
  out.rateMax = current * fast;
  out.earliest = addDays(today, Math.ceil((remaining / out.rateMax) * 7));
  out.latest = addDays(today, Math.ceil((remaining / out.rateMin) * 7));
  out.message = `Realistisk tager det ${Math.ceil(remaining / out.rateMax)}–${Math.ceil(remaining / out.rateMin)} uger.`;

  let paceAdvice = '';
  if (out.trendRate !== null) {
    const toward = out.trendRate * sign; // kg per week in the right direction
    if (toward > 0.05) {
      const days = Math.ceil((remaining / toward) * 7);
      if (days <= 3 * 365) out.trendDate = addDays(today, days);
    }
    if (toward > out.rateMax * 1.15) {
      out.status = 'fast';
      out.message = `Du er foran: ${fmt(toward, 2)} kg om ugen er hurtigere end anbefalet.`;
      paceAdvice = out.direction === 'down'
        ? 'Spis ca. 200 kcal mere om dagen, så du bevarer musklerne.'
        : 'Spis ca. 200 kcal mindre om dagen, så mere af vægten bliver muskler.';
    } else if (toward >= out.rateMin * 0.85) {
      out.status = 'on';
      out.message = `Du er på sporet med ${fmt(toward, 2)} kg om ugen.`;
    } else {
      out.status = 'behind';
      out.message = toward <= 0.05
        ? 'Du er bagud: vægten har ikke flyttet sig mod målet de seneste uger.'
        : `Du er lidt bagud med ${fmt(toward, 2)} kg om ugen.`;
      paceAdvice = out.direction === 'down'
        ? 'Spis ca. 150 kcal mindre om dagen, og vej dig mindst 3 gange om ugen.'
        : 'Spis ca. 150 kcal mere om dagen, gerne omkring træningen.';
    }
  }

  // Too fast is a health matter and wins over habits.
  out.advice = (out.status === 'fast' ? paceAdvice : habitAdvice() || paceAdvice)
    || (out.status === 'on' ? 'Skift ingenting. Fortsæt som nu.' : 'Vej dig 2–3 gange om ugen. Efter 3 uger regner vi på din faktiske kurve.');
  return out;
}

// ---------- Strength ----------

/** Estimated one-rep max (Epley). */
export const epley = (kg, reps) => (reps <= 1 ? kg : kg * (1 + Math.min(reps, 15) / 30));

export function bestE1rm(sets) {
  let best = 0;
  for (const s of sets) if (s.done && s.kg > 0 && s.reps > 0) best = Math.max(best, epley(s.kg, s.reps));
  return best;
}

/**
 * Sum of best estimated 1RM across the main lifts over time. The main lifts are
 * the (up to four) most often trained lifts for which isMain(exId) is true.
 */
export function strengthTrend(sessions, isMain) {
  const done = (sessions || []).filter((s) => s.finishedAt).sort((a, b) => a.startedAt.localeCompare(b.startedAt));
  const count = {};
  for (const s of done) {
    for (const id of new Set(s.sets.filter((x) => x.done && x.kg > 0).map((x) => x.exId))) {
      if (isMain(id)) count[id] = (count[id] || 0) + 1;
    }
  }
  const lifts = Object.keys(count).sort((a, b) => count[b] - count[a]).slice(0, 4);
  const latest = {};
  const points = [];
  for (const s of done) {
    let changed = false;
    for (const id of lifts) {
      const best = bestE1rm(s.sets.filter((x) => x.exId === id));
      if (best) { latest[id] = best; changed = true; }
    }
    if (changed && Object.keys(latest).length === lifts.length) {
      points.push({ date: isoDate(new Date(s.startedAt)), kg: lifts.reduce((sum, id) => sum + latest[id], 0) });
    }
  }
  return { lifts, points };
}
