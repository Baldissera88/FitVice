// Goal: weight trend, waist, verdict, milestones, timeline and strength.

import { h, num, parseNum, toast, dateText, lineChart, confirmDialog, dialog } from '../ui.js';
import {
  trendSeries, sortedWeights, strengthTrend, weightTrend, milestones, isoDate, noDeficitReason, TREND_REASONS,
} from '../nutrition.js';
import { exerciseById, usesWeight } from '../program.js';
import { dailyTargets, timeline, latestWeight } from '../context.js';
import { weeklyReview } from '../review.js';
import { weightForm, saveWeight } from './today.js';

const STATUS = { ahead: 'Foran', fast: 'For hurtigt', on: 'På sporet', behind: 'Bagud', reached: 'Målet er nået' };
const LONG = { day: 'numeric', month: 'long', year: 'numeric' };
const row = (label, value) => h('div', { class: 'kv' }, h('dt', {}, label), h('dd', {}, value));

function strengthCard(state) {
  const main = (id) => { const ex = exerciseById(id); return ex.compound && usesWeight(ex); };
  const { lifts, points } = strengthTrend(state.sessions, main);
  return h('section', { class: 'card' },
    h('h3', {}, 'Styrketrend'),
    points.length >= 2 ? [
      lineChart({ series: [{ points, cls: 'series-trend', dots: true }], label: 'Samlet anslået maksimal styrke over tid' }),
      h('p', { class: 'muted small' }, `Summen af anslået 1RM (Epley) i ${lifts.map((id) => exerciseById(id).name.toLowerCase()).join(', ')}.`),
    ] : h('p', { class: 'muted' }, 'Log mindst to pas med vægte, så viser vi din styrkeudvikling her.'),
  );
}

async function editWeight(ctx, entry) {
  let text = num(entry.kg);
  const ok = await dialog({
    title: `Ret vejning ${dateText(entry.date)}`,
    body: h('input', { type: 'text', inputmode: 'decimal', 'aria-label': 'Ny vægt i kg', autocomplete: 'off', value: text, oninput: (e) => { text = e.target.value; } }),
    actions: [{ label: 'Gem', value: true, kind: 'primary' }, { label: 'Annuller', value: false }],
  });
  if (ok && await saveWeight(ctx, parseNum(text), entry.date)) ctx.render();
}

function weightCard(ctx, t) {
  const { state } = ctx;
  const weights = sortedWeights(state.weights);
  return h('section', { class: 'card weight' },
    h('h3', {}, 'Vægt'),
    weights.length ? [
      lineChart({
        series: [
          { points: weights, cls: 'series-raw', dots: true, line: false },
          { points: trendSeries(weights), cls: 'series-trend', dots: weights.length === 1 },
        ],
        target: t.hasTarget ? t.target : null,
        label: 'Vægt over tid med udjævnet kurve',
      }),
      h('p', { class: 'legend' }, h('span', { class: 'key raw' }, 'Målinger'), h('span', { class: 'key trend' }, 'Trendvægt'),
        t.hasTarget ? h('span', { class: 'key goal' }, 'Målvægt') : null),
    ] : h('p', { class: 'muted' }, 'Gem din første vægt herunder.'),
    weightForm(ctx, ctx.render, { dated: true }),
    weights.length ? h('details', {},
      h('summary', {}, 'Seneste målinger'),
      h('ul', { class: 'log' }, weights.slice(-14).reverse().map((w) => h('li', {},
        h('span', {}, dateText(w.date)), h('span', { class: 'numbers' }, `${num(w.kg)} kg`),
        h('span', {},
          h('button', { type: 'button', class: 'btn small quiet', 'aria-label': `Ret målingen ${dateText(w.date)}`, onclick: () => editWeight(ctx, w) }, 'Ret'),
          h('button', {
            type: 'button', class: 'btn small quiet', 'aria-label': `Slet målingen ${dateText(w.date)}`,
            onclick: async () => {
              if (!(await confirmDialog('Slet måling?', `${num(w.kg)} kg fra ${dateText(w.date)}`, 'Slet', 'danger'))) return;
              state.weights = state.weights.filter((x) => x.date !== w.date);
              await ctx.save();
              ctx.render();
            },
          }, 'Slet'),
        ),
      ))),
    ) : null,
  );
}

function waistCard(ctx) {
  const { state } = ctx;
  const list = state.measures.slice().sort((a, b) => a.date.localeCompare(b.date));
  const input = h('input', { type: 'text', inputmode: 'decimal', autocomplete: 'off', name: 'waist', 'aria-label': 'Talje i cm', placeholder: list.length ? num(list.at(-1).waistCm) : 'cm' });
  return h('section', { class: 'card waist' },
    h('h3', {}, 'Talje'),
    h('p', { class: 'muted small' }, 'Mål én gang om ugen i navlehøjde, afslappet og om morgenen.'),
    list.length >= 2 ? lineChart({ series: [{ points: list.map((m) => ({ date: m.date, kg: m.waistCm })), cls: 'series-trend', dots: true }], label: 'Taljemål over tid', unit: 'cm' }) : null,
    h('form', {
      class: 'row', novalidate: true,
      onsubmit: async (e) => {
        e.preventDefault();
        const cm = parseNum(input.value);
        if (!(cm >= 40 && cm <= 250)) { toast('Skriv taljen i cm, fx 88.'); return; }
        const before = list.filter((m) => m.date !== isoDate()).at(-1);
        if (before && Math.abs(cm - before.waistCm) > 5
          && !(await confirmDialog('Er målet rigtigt?', `Sidst målte du ${num(before.waistCm)} cm.`, `Gem ${num(cm)} cm`))) return;
        state.measures = state.measures.filter((m) => m.date !== isoDate()).concat({ date: isoDate(), waistCm: cm });
        await ctx.save();
        toast(`Talje gemt: ${num(cm)} cm`);
        ctx.render();
      },
    }, input, h('button', { type: 'submit', class: 'btn' }, 'Gem talje')),
    list.length ? h('details', {},
      h('summary', {}, 'Seneste taljemål'),
      h('ul', { class: 'log' }, list.slice(-10).reverse().map((m) => h('li', {},
        h('span', {}, dateText(m.date)), h('span', { class: 'numbers' }, `${num(m.waistCm)} cm`),
        h('button', {
          type: 'button', class: 'btn small quiet', 'aria-label': `Slet taljemålet ${dateText(m.date)}`,
          onclick: async () => {
            if (!(await confirmDialog('Slet taljemål?', `${num(m.waistCm)} cm fra ${dateText(m.date)}`, 'Slet', 'danger'))) return;
            state.measures = state.measures.filter((x) => x !== m);
            await ctx.save();
            ctx.render();
          },
        }, 'Slet'),
      ))),
    ) : null,
  );
}

function verdictCard(state) {
  const { verdict } = weeklyReview(state);
  const trend = weightTrend(state.weights);
  return h('section', { class: `card verdict ${verdict.status}` },
    h('p', { class: 'eyebrow' }, 'Status'),
    h('h2', {}, verdict.headline),
    h('p', {}, verdict.why),
    h('p', { class: 'advice' }, verdict.action),
    trend.confidence === 'low' ? h('p', { class: 'muted small' }, TREND_REASONS[trend.reason]) : null,
  );
}

function milestoneCard(state) {
  const weights = sortedWeights(state.weights);
  const trend = weightTrend(state.weights);
  const rate = trend.confidence === 'ok' ? trend.rate : null;
  const target = state.profile.targetWeightKg;
  const allowed = !noDeficitReason(state.profile, latestWeight(state), new Date().getFullYear());
  const weight = target && weights.length && (allowed || target >= weights[0].kg)
    ? milestones({ start: weights[0].kg, current: trend.latest ?? weights.at(-1).kg, target, perWeek: rate }) : [];
  const waistList = state.measures.slice().sort((a, b) => a.date.localeCompare(b.date));
  const span = waistList.length >= 3 ? (new Date(waistList.at(-1).date) - new Date(waistList[0].date)) / 604800000 : 0;
  const waist = ['recomp', 'fatloss'].includes(state.profile.goal) && allowed && waistList.length
    ? milestones({ start: waistList[0].waistCm, current: waistList.at(-1).waistCm, perWeek: span >= 3 ? (waistList.at(-1).waistCm - waistList[0].waistCm) / span : null })
    : [];
  if (!weight.length && !waist.length) return null;
  const items = (list, unit) => list.map((m) => h('li', { class: m.done ? 'done' : '' },
    h('span', {}, `${m.done ? '✓ ' : ''}${num(m.value)} ${unit}`),
    h('span', { class: 'muted small' }, m.done ? 'nået' : m.date ? `ca. ${dateText(m.date, { day: 'numeric', month: 'short' })}` : 'dato følger med flere målinger')));
  return h('section', { class: 'card' },
    h('h3', {}, 'Delmål'),
    weight.length ? [h('h4', {}, 'Vægt'), h('ul', { class: 'log milestones' }, items(weight, 'kg'))] : null,
    waist.length ? [h('h4', {}, 'Talje'), h('ul', { class: 'log milestones' }, items(waist, 'cm'))] : null,
  );
}

export function goal(ctx) {
  const { state } = ctx;
  const t = timeline(state);
  const target = dailyTargets(state);

  // Waist and strength can show progress while the scale lags; say so instead of "behind".
  const recomposing = state.profile.goal === 'recomp' && t.status === 'behind' && weeklyReview(state).verdict.status === 'on-track';

  return h('div', {},
    h('h1', {}, 'Mål'),
    verdictCard(state),
    weightCard(ctx, t),
    waistCard(ctx),
    milestoneCard(state),
    h('section', { class: 'card' },
      h('h3', {}, 'Tidslinje'),
      t.status && !recomposing ? h('p', { class: `status ${t.status}` }, STATUS[t.status]) : null,
      h('p', { class: 'lead' }, recomposing ? 'Vægten går langsommere end planen, men talje og styrke viser fremgang.' : t.message),
      !t.hasTarget ? h('p', { class: 'muted' }, 'Ved recomposition kan vægten stå stille, mens du skifter fedt ud med muskler. Sammenlign billeder hver 3.–4. uge, følg styrketrenden, og læg mærke til hvordan tøjet sidder.') : null,
      t.earliest ? h('dl', {},
        row('Tidligst', dateText(t.earliest, LONG)),
        row('Senest', dateText(t.latest, LONG)),
        row('Med din nuværende kurve', t.trendDate ? dateText(t.trendDate, LONG)
          : t.trendRate === null ? 'Kommer med flere vejninger' : 'Kan ikke beregnes endnu'),
      ) : null,
      t.advice && !recomposing ? h('p', { class: 'advice' }, t.advice) : null,
    ),
    h('section', { class: 'card' },
      h('h3', {}, 'Hvad skal der til'),
      h('dl', {},
        row('Træning', `${state.profile.daysPerWeek} pas à ${state.profile.minutes} min om ugen`),
        row('Protein', `${target.proteinG} g om dagen`),
        row('Energi', `${target.kcal} kcal om dagen`),
        t.rateMin && t.earliest ? row('Sikkert tempo', `${num(t.rateMin, 2)}–${num(t.rateMax, 2)} kg om ugen`) : null,
        row('Forventet tid', t.earliest ? `${dateText(t.earliest, { month: 'short', year: 'numeric' })} – ${dateText(t.latest, { month: 'short', year: 'numeric' })}`
          : t.status === 'reached' ? 'Du er der' : 'Synlige forandringer efter ca. 8–12 uger'),
      ),
      h('p', { class: 'muted small' }, 'Datoerne er skøn, ikke løfter. Søvn, stress og væske flytter vægten fra dag til dag.'),
    ),
    !t.hasTarget || strengthTrend(state.sessions, (id) => usesWeight(exerciseById(id))).points.length >= 2 ? strengthCard(state) : null,
  );
}
