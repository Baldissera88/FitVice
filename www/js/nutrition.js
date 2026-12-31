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
export const PROTEIN_MAX_G = 220;
export const calorieFloor = (sex) => (sex === 'f' ? 1200 : 1500);

export const bmiOf = (kg, heightCm) => kg / (heightCm / 100) ** 2;

/** Body weight used for protein: actual, but no more than BMI 27 would weigh. */
export const referenceWeight = (kg, heightCm) => (heightCm > 0 ? Math.min(kg, 27 * (heightCm / 100) ** 2) : kg);

/** Why a calorie deficit must not be advised for this person, or null. */
export function noDeficitReason(profile, kg, year = new Date().getFullYear()) {
  if (year - profile.birthYear < 18) return 'minor';
  if (profile.heightCm > 0 && kg > 0 && bmiOf(kg, profile.heightCm) < 20) return 'lean';
  return null;
}

/** `expenditure` is the result of adaptiveExpenditure(), when there is one. */
export function targets(profile, kg, year = new Date().getFullYear(), expenditure = null) {
  const base = bmr(profile, kg, year);
  const formula = base * activityFactor(profile.daysPerWeek);
  const blocked = noDeficitReason(profile, kg, year);
  // Under the no-deficit rule a learnt expenditure can only raise the target, never lower it.
  const adaptive = expenditure?.kcal > 0 && !(blocked && expenditure.kcal < formula);
  const tdee = adaptive ? expenditure.kcal : formula;
  const adjust = GOAL_ADJUST[profile.goal] ?? 0;
  const raw = tdee * (1 + (blocked ? Math.max(0, adjust) : adjust));
  const floor = calorieFloor(profile.sex);
  const floorUsed = raw < floor;
  const protein = referenceWeight(kg, profile.heightCm) * (PROTEIN_PER_KG[profile.goal] ?? 1.6);
  return {
    bmr: Math.round(base),
    tdee: Math.round(tdee / 10) * 10,
    formulaTdee: Math.round(formula / 10) * 10,
    kcal: Math.max(Math.round(Math.max(raw, floor) / 10) * 10, blocked ? Math.round(formula / 10) * 10 : 0),
    floor,
    floorUsed,
    proteinG: Math.min(PROTEIN_MAX_G, Math.round(protein / 5) * 5),
    source: adaptive ? 'adaptive' : 'formula',
    basedOnDays: expenditure?.basedOnDays || 0,
    note: blocked && adjust < 0
      ? blocked === 'minor'
        ? 'Du er under 18, så der regnes ikke med kalorieunderskud. Spis til vedligehold.'
        : 'Din vægt ligger lavt i forhold til højden, så der regnes ikke med kalorieunderskud.'
      : null,
  };
}

// ---------- Trend weight ----------

const HALF_LIFE_DAYS = 10;

/**
 * Time-aware exponential smoothing. Alongside each smoothed weight `kg`, `day`
 * is the date smoothed the same way, so slopes are not biased by the lag.
 */
function smooth(weights) {
  const list = sortedWeights(weights);
  let kg = 0;
  let day = 0;
  return list.map((w, i) => {
    const at = daysBetween(list[0].date, w.date);
    const alpha = i ? 1 - 0.5 ** (Math.max(1, at - daysBetween(list[0].date, list[i - 1].date)) / HALF_LIFE_DAYS) : 1;
    kg += alpha * (w.kg - kg);
    day += alpha * (at - day);
    return { date: w.date, kg, day, at, raw: w.kg };
  });
}

/** One smoothed point per weigh-in. */
export const trendSeries = (weights) => smooth(weights).map(({ date, kg }) => ({ date, kg }));

/** Least-squares fit; returns slope, intercept and the sum of squares of x. */
function fit(xs, ys) {
  const mx = xs.reduce((s, x) => s + x, 0) / xs.length;
  const my = ys.reduce((s, y) => s + y, 0) / ys.length;
  let num = 0;
  let den = 0;
  xs.forEach((x, i) => { num += (x - mx) * (ys[i] - my); den += (x - mx) ** 2; });
  const slope = den ? num / den : 0;
  return { slope, at: (x) => my + slope * (x - mx), den };
}

/**
 * Rate of change over the last six weeks up to today.
 * Returns { rate (kg/week or null), confidence: 'low'|'ok', reason, entries, days, latest }.
 */
export function weightTrend(weights, { today = isoDate(), span = 42 } = {}) {
  const series = smooth((weights || []).filter((w) => w.date <= today));
  const latest = series.at(-1)?.kg ?? null;
  const recent = series.filter((p) => daysBetween(p.date, today) <= span);
  const out = { rate: null, confidence: 'low', reason: null, entries: recent.length, days: 0, latest };
  if (series.length && daysBetween(series.at(-1).date, today) > 10) return { ...out, reason: 'stale' };
  if (recent.length < 3) return { ...out, reason: 'few' };
  out.days = recent.at(-1).at - recent[0].at;
  if (out.days < 20) return { ...out, reason: 'short' };
  out.rate = fit(recent.map((p) => p.day), recent.map((p) => p.kg)).slope * 7;
  // How much of the slope could be daily noise: standard error from the raw weigh-ins.
  const xs = recent.map((p) => p.at);
  const line = fit(xs, recent.map((p) => p.raw));
  const variance = recent.reduce((s, p) => s + (p.raw - line.at(p.at)) ** 2, 0) / Math.max(1, recent.length - 2);
  const error = Math.sqrt(variance / line.den) * 7;
  if (recent.length < 8) return { ...out, reason: 'few' };
  if (error > 0.2) return { ...out, reason: 'noisy' };
  return { ...out, confidence: 'ok' };
}

export const TREND_REASONS = {
  stale: 'Din seneste vejning er mere end 10 dage gammel.',
  few: 'Der er for få vejninger endnu. Vej dig 2–3 gange om ugen.',
  short: 'Vejningerne dækker under 3 uger endnu.',
  noisy: 'Vægten svinger for meget til at sige noget sikkert endnu.',
};

/** True when a new weigh-in is more than 4 % from the trend and should be confirmed. */
export function isOutlier(weights, date, kg) {
  const others = (weights || []).filter((w) => w.date !== date);
  // Overwriting the only weigh-in there is: compare with the value being replaced.
  const earlier = others.length ? others : weights || [];
  if (!earlier.length) return false;
  const before = earlier.filter((w) => w.date <= date);
  const reference = before.length ? smooth(before).at(-1).kg : sortedWeights(earlier)[0].kg;
  return Math.abs(kg - reference) / reference > 0.04;
}

// ---------- Adaptive energy ----------

const KCAL_PER_KG = 7700;

const WINDOW_DAYS = 56;
const WATER_STEP_KG = 1.2;

/**
 * Takes sudden steps out of the weigh-ins: more than 1.2 kg within three days is
 * water, not tissue. Returns the levelled weigh-ins and the spans that were cut.
 */
function removeWaterSteps(weights) {
  const list = sortedWeights(weights);
  const spans = [];
  let offset = 0;
  const out = list.map((w, i) => {
    const prev = list[i - 1];
    if (prev && daysBetween(prev.date, w.date) <= 3 && Math.abs(w.kg - prev.kg) > WATER_STEP_KG) {
      offset += w.kg - prev.kg;
      spans.push([prev.date, w.date]);
    }
    return { date: w.date, kg: w.kg - offset };
  });
  return { weights: out, spans };
}

const median = (values) => {
  const v = values.slice().sort((a, b) => a - b);
  return (v[Math.floor((v.length - 1) / 2)] + v[Math.ceil((v.length - 1) / 2)]) / 2;
};

/**
 * Expenditure learnt from what was eaten and how the trend moved, over the last
 * eight weeks. Only days the user marked complete count, and a day far below the
 * usual is taken as half logged. Moves at most 10 % from the formula per 14 such days.
 */
export function adaptiveExpenditure(weights, foodDays, { today = isoDate(), formulaTdee } = {}) {
  const inWindow = (date) => date <= today && daysBetween(date, today) < WINDOW_DAYS;
  const level = removeWaterSteps((weights || []).filter((w) => inWindow(w.date)));
  const marked = Object.entries(foodDays || {}).filter(([date, d]) => inWindow(date) && d?.complete === true && d.kcal >= 800);
  const usual = marked.length ? median(marked.map(([, d]) => d.kcal)) : 0;
  const complete = marked.filter(([date, d]) => d.kcal >= 0.6 * usual
    && !level.spans.some(([from, to]) => date > from && date <= to));
  const recent = complete.filter(([date]) => daysBetween(date, today) < 28);
  const out = { kcal: null, confidence: 'low', basedOnDays: recent.length };
  const trend = weightTrend(level.weights, { today });
  if (recent.length < 10 || trend.confidence !== 'ok') return out;
  const intake = recent.reduce((s, [, d]) => s + d.kcal, 0) / recent.length;
  let kcal = intake - (trend.rate / 7) * KCAL_PER_KG;
  if (formulaTdee > 0) {
    const room = Math.min(0.3, 0.1 * Math.max(1, Math.floor(complete.length / 14)));
    kcal = Math.min(formulaTdee * (1 + room), Math.max(formulaTdee * (1 - room), kcal));
  }
  return { kcal: Math.round(kcal / 10) * 10, confidence: 'ok', basedOnDays: recent.length };
}

// ---------- Waist and verdict ----------

/** Change in waist in cm per four weeks, or null without three measurements spanning three weeks. */
export function waistRate(measures, today = isoDate()) {
  const list = (measures || []).filter((m) => m.waistCm > 0 && m.date <= today && daysBetween(m.date, today) <= 56)
    .sort((a, b) => a.date.localeCompare(b.date));
  if (list.length < 3 || daysBetween(list[0].date, list.at(-1).date) < 21 || daysBetween(list.at(-1).date, today) > 21) return null;
  return fit(list.map((m) => daysBetween(list[0].date, m.date)), list.map((m) => m.waistCm)).slope * 28;
}

const VERDICTS = {
  'on-track': 'Du er på rette vej',
  'eat-less': 'Spis lidt mindre',
  'eat-more': 'Spis lidt mere',
  'move-more': 'Bevæg dig lidt mere',
  'train-more': 'Få trænet mere',
  'need-data': 'Der mangler tal',
};

/**
 * The only way the app may suggest eating less. It needs the current target and the
 * floor; without room between them the advice is movement and patience instead.
 */
export function cutAdvice({ targetKcal, floorKcal, amount = 150, tail = '' }) {
  if (targetKcal - floorKcal >= amount) return { atFloor: false, text: `Spis ca. ${amount} kcal mindre om dagen${tail}.` };
  const why = targetKcal > 0 && floorKcal > 0
    ? `Dit kaloriemål på ${targetKcal} kcal er ved appens minimum på ${floorKcal} kcal, så maden skal ikke længere ned. `
    : '';
  return { atFloor: true, text: `${why}Gå 2.000–3.000 skridt mere om dagen, eller læg en rask gåtur ind, og giv det et par uger.` };
}

/** Kg per week below which a trend counts as falling. */
const FALLING = -0.1;

/**
 * One verdict from trend weight (kg/week, null when unsure), waist (cm per 4 weeks),
 * strength (% change), adherence (share of planned sessions) and protein.
 */
export function recompVerdict({
  weightRate = null, waistRatePer4w = null, strengthChangePct = null, adherence = null,
  proteinAvg = null, proteinTarget = null, goal = 'recomp', noDeficit = false, targetKcal = null, floorKcal = null,
}) {
  const waist = waistRatePer4w;
  const weight = weightRate;
  const strong = strengthChangePct !== null && strengthChangePct >= 1;
  const weaker = strengthChangePct !== null && strengthChangePct <= -4;
  const lowProtein = proteinAvg !== null && proteinTarget > 0 && proteinAvg < proteinTarget * 0.85;
  const protein = lowProtein ? `Kom op på ca. ${proteinTarget} g protein om dagen.` : null;
  const verdict = (status, why, action) => ({ status, headline: VERDICTS[status], why, action });
  const needData = () => verdict('need-data',
    'Der er ikke nok sikre målinger til at sige noget om din kost endnu.',
    'Vej dig 2–3 gange om ugen, og mål taljen en gang om ugen.');
  // Eating advice needs a trustworthy weight trend, and a deficit must be allowed.
  const eatLess = (why) => {
    if (weight === null) return needData();
    if (noDeficit) return verdict('on-track', why, protein || 'Spis til vedligehold, og bliv ved med at træne.');
    const cut = cutAdvice({ targetKcal, floorKcal, tail: ', og bevar proteinet' });
    return verdict(cut.atFloor ? 'move-more' : 'eat-less', why, cut.text);
  };
  const eatMore = (why) => (weight === null ? needData() : verdict('eat-more', why, 'Læg ca. 150–200 kcal til om dagen, gerne omkring træningen.'));

  // Safety first: someone who must not be in a deficit and is losing weight needs more food.
  if (noDeficit && weight !== null && weight < FALLING) {
    return eatMore('Vægten falder, og med din alder eller vægt skal den ikke det.');
  }
  if (adherence !== null && adherence < 0.6) {
    return verdict('train-more', 'Du har gennemført under 60 % af de planlagte pas, og så kan vægt og mål ikke flytte sig meget.',
      'Sæt de næste pas i kalenderen, eller skru ned til færre dage i Program.');
  }
  if (weight === null && waist === null) return needData();
  const steady = () => verdict('on-track', 'Tallene bevæger sig, som de skal.', protein || 'Skift ingenting. Fortsæt som nu.');

  if (goal === 'muscle') {
    if ((weight !== null && weight > 0.4) || (waist !== null && waist > 1)) return eatLess('Du tager hurtigere på, end muskler kan nå at vokse.');
    if (weight !== null && weight <= 0) return eatMore('Vægten står stille eller falder, så der er ikke overskud til at bygge muskler.');
    return weight === null ? needData() : steady();
  }
  if (weight !== null && weight < -1) return eatMore('Vægten falder hurtigere end godt er for dine muskler.');
  if (goal === 'fatloss') {
    if (weight !== null && weight <= -0.2) return steady();
    if (waist !== null && waist <= -0.5) return verdict('on-track', 'Taljen bliver mindre, selv om vægten ikke flytter sig meget.', protein || 'Skift ingenting. Fortsæt som nu.');
    return eatLess('Hverken vægt eller talje går nedad.');
  }
  if (weaker && weight !== null && weight < -0.4) return eatMore('Styrken falder, mens vægten går ned.');
  if (waist !== null && waist <= -0.5 && !weaker) {
    return verdict('on-track', strong ? 'Taljen bliver mindre, og du bliver stærkere. Det er præcis recomposition.' : 'Taljen bliver mindre, og styrken holder.',
      protein || 'Skift ingenting. Fortsæt som nu.');
  }
  if (waist !== null && waist >= 0.5 && goal !== 'health') return eatLess('Taljen vokser.');
  if (weight !== null && weight > 0.2 && goal !== 'health' && !(waist !== null && waist < 0)) return eatLess('Vægten går opad.');
  if (weaker) return verdict('train-more', 'Styrken er faldet de seneste uger.', protein || 'Sov godt, og gennemfør alle sæt i de næste pas.');
  if (goal === 'health') return steady();
  if (strong) return verdict('on-track', waist === null ? 'Du bliver stærkere, og vægten er rolig. Mål taljen for at se, om fedtet flytter sig.' : 'Du bliver stærkere, og talje og vægt holder.',
    protein || 'Skift ingenting. Fortsæt som nu.');
  if (waist === null) return verdict('need-data', 'Vægten alene kan ikke vise, om du skifter fedt ud med muskler.', 'Mål taljen en gang om ugen i navlehøjde. Der skal mindst 3 mål over 3 uger til.');
  return verdict('train-more', 'Hverken styrke eller talje har flyttet sig endnu.', protein || 'Gå efter en gentagelse mere end sidst i hvert sæt.');
}

/** 7-entry moving average, one point per weigh-in. */
export function movingAverage(weights, size = 7) {
  const list = sortedWeights(weights);
  return list.map((w, i) => {
    const window = list.slice(Math.max(0, i - size + 1), i + 1);
    return { date: w.date, kg: window.reduce((s, x) => s + x.kg, 0) / window.length };
  });
}

/** Average percent change in best e1RM per lift over the last six weeks, or null. */
export function strengthChange(sessions, today = isoDate(), span = 42) {
  const done = (sessions || []).filter((s) => s.finishedAt).sort((a, b) => a.startedAt.localeCompare(b.startedAt))
    .filter((s) => { const age = daysBetween(isoDate(new Date(s.startedAt)), today); return age >= 0 && age <= span; });
  const lifts = new Map();
  for (const s of done) {
    for (const id of new Set(s.sets.map((x) => x.exId))) {
      const best = bestE1rm(s.sets.filter((x) => x.exId === id));
      if (best) lifts.set(id, [...(lifts.get(id) || []), best]);
    }
  }
  const changes = [...lifts.values()].filter((v) => v.length >= 2).map((v) => (v.at(-1) / v[0] - 1) * 100);
  return changes.length ? changes.reduce((a, b) => a + b, 0) / changes.length : null;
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
 * opts: { today, proteinAvg, proteinTarget, targetKcal, floorKcal }
 */
export function estimateTimeline(profile, weights, sessions, opts = {}) {
  const out = paceTimeline(profile, weights, sessions, opts);
  const year = Number((opts.today || isoDate()).slice(0, 4));
  if (out.trendRate !== null && out.trendRate < FALLING && noDeficitReason(profile, out.current, year)) {
    // No praise and no pace talk: the only advice is to eat more.
    Object.assign(out, {
      status: null, warning: out.warning || 'no-deficit', earliest: null, latest: null, trendDate: null,
      message: 'Vægten falder, og med din alder eller vægt skal den ikke det.',
      advice: 'Spis ca. 200 kcal mere om dagen, og tal med din læge, hvis vægten bliver ved med at falde.',
    });
  }
  return out;
}

function paceTimeline(profile, weights, sessions, opts) {
  const today = opts.today || isoDate();
  const list = sortedWeights(weights);
  const current = list.length ? list[list.length - 1].kg : null;
  const trend = weightTrend(list, { today });
  const target = profile.targetWeightKg || null;
  const perWeek = sessionsPerWeek(sessions, today, list[0]?.date);
  const out = {
    hasTarget: !!target, current, target, direction: 'hold',
    rateMin: null, rateMax: null, earliest: null, latest: null,
    trendRate: trend.confidence === 'ok' ? trend.rate : null, confidence: trend.confidence, trendDate: null, status: null,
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
  // One odd weigh-in does not reach the goal on its own.
  if (out.direction === 'hold' || (remaining <= 0.3 && (target - trend.latest) * sign <= 1.5)) {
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

  if (out.direction === 'down' && noDeficitReason(profile, current, Number(today.slice(0, 4)))) {
    out.earliest = null;
    out.latest = null;
    out.warning = 'no-deficit';
    out.message = 'Med din alder eller vægt regner appen ikke med vægttab.';
    out.advice = 'Fokusér på styrke og god mad, eller tal med din læge.';
    return out;
  }

  const less = (amount, tail) => cutAdvice({ targetKcal: opts.targetKcal, floorKcal: opts.floorKcal, amount, tail }).text;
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
        : less(200, ', så mere af vægten bliver muskler');
    } else if (toward >= out.rateMin * 0.85) {
      out.status = 'on';
      out.message = `Du er på sporet med ${fmt(toward, 2)} kg om ugen.`;
    } else {
      out.status = 'behind';
      out.message = toward <= 0.05
        ? 'Du er bagud: vægten har ikke flyttet sig mod målet de seneste uger.'
        : `Du er lidt bagud med ${fmt(toward, 2)} kg om ugen.`;
      paceAdvice = out.direction === 'down'
        ? less(150, ', og vej dig mindst 3 gange om ugen')
        : 'Spis ca. 150 kcal mere om dagen, gerne omkring træningen.';
    }
  }

  if (out.trendRate === null) {
    // Without a trustworthy curve there is nothing to say about food.
    const missing = TREND_REASONS[trend.reason] || TREND_REASONS.few;
    const training = perWeek !== null && perWeek < profile.daysPerWeek * 0.8 ? `${habitAdvice()} ` : '';
    out.advice = `${training}${missing} Indtil da ændrer vi ikke på kosten.`;
    return out;
  }
  // Too fast is a health matter and wins over habits.
  out.advice = (out.status === 'fast' ? paceAdvice : habitAdvice() || paceAdvice)
    || 'Skift ingenting. Fortsæt som nu.';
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

/**
 * Small steps from `start` towards `target` (or downwards without one). Passed
 * steps are marked; coming ones get a date when `perWeek` moves the right way.
 */
export function milestones({ start, current, target = null, size = 2, direction = -1, perWeek = null, today = isoDate() }) {
  if (!(start > 0) || !(current > 0)) return [];
  const sign = target ? Math.sign(target - start) || direction : direction;
  const gained = (current - start) * sign;
  const goal = target ? (target - start) * sign : Infinity;
  const out = [];
  for (let n = 1; out.filter((m) => !m.done).length < 2 && n <= 100; n++) {
    const change = Math.min(n * size, goal);
    const value = start + sign * change;
    const done = gained >= change - 1e-9;
    const speed = perWeek === null ? 0 : perWeek * sign;
    const days = speed > 0.02 ? Math.ceil(((change - gained) / speed) * 7) : null;
    out.push({ value, change, done, date: !done && days !== null && days <= 1095 ? addDays(today, days) : null });
    if (change >= goal) break;
  }
  return out.slice(-4);
}
