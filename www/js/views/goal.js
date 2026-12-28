// Goal: weight log with trend, honest timeline and strength development.

import { h, num, dateText, lineChart, confirmDialog } from '../ui.js';
import { movingAverage, sortedWeights, strengthTrend } from '../nutrition.js';
import { exerciseById, usesWeight } from '../program.js';
import { dailyTargets, timeline } from '../context.js';
import { weightForm } from './today.js';

const STATUS = { ahead: 'Foran', fast: 'For hurtigt', on: 'På sporet', behind: 'Bagud', reached: 'Målet er nået' };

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

export function goal(ctx) {
  const { state } = ctx;
  const weights = sortedWeights(state.weights);
  const t = timeline(state);
  const target = dailyTargets(state);
  const long = { day: 'numeric', month: 'long', year: 'numeric' };
  const row = (label, value) => h('div', { class: 'kv' }, h('dt', {}, label), h('dd', {}, value));

  return h('div', {},
    h('h1', {}, 'Mål'),
    h('section', { class: 'card' },
      h('h3', {}, 'Vægt'),
      weights.length ? [
        lineChart({
          series: [
            { points: weights, cls: 'series-raw', dots: true, line: false },
            { points: movingAverage(weights), cls: 'series-trend', dots: weights.length === 1 },
          ],
          target: t.hasTarget ? t.target : null,
          label: 'Vægt over tid med 7-punkts gennemsnit',
        }),
        h('p', { class: 'legend' }, h('span', { class: 'key raw' }, 'Målinger'), h('span', { class: 'key trend' }, 'Gennemsnit af 7'),
          t.hasTarget ? h('span', { class: 'key goal' }, 'Målvægt') : null),
      ] : h('p', { class: 'muted' }, 'Gem din første vægt herunder.'),
      weightForm(ctx, ctx.render),
      weights.length ? h('details', {},
        h('summary', {}, 'Seneste målinger'),
        h('ul', { class: 'log' }, weights.slice(-10).reverse().map((w) => h('li', {},
          h('span', {}, dateText(w.date)), h('span', { class: 'numbers' }, `${num(w.kg)} kg`),
          h('button', {
            type: 'button', class: 'btn small quiet', 'aria-label': `Slet målingen ${dateText(w.date)}`,
            onclick: async () => {
              if (!(await confirmDialog('Slet måling?', `${num(w.kg)} kg fra ${dateText(w.date)}`, 'Slet', 'danger'))) return;
              state.weights = state.weights.filter((x) => x.date !== w.date);
              await ctx.save();
              ctx.render();
            },
          }, 'Slet'),
        ))),
      ) : null,
    ),
    h('section', { class: 'card' },
      h('h3', {}, 'Tidslinje'),
      t.status ? h('p', { class: `status ${t.status}` }, STATUS[t.status]) : null,
      h('p', { class: 'lead' }, t.message),
      !t.hasTarget ? h('p', { class: 'muted' }, 'Ved recomposition kan vægten stå stille, mens du skifter fedt ud med muskler. Sammenlign billeder hver 3.–4. uge, følg styrketrenden, og læg mærke til hvordan tøjet sidder.') : null,
      t.earliest ? h('dl', {},
        row('Tidligst', dateText(t.earliest, long)),
        row('Senest', dateText(t.latest, long)),
        row('Med din nuværende kurve', t.trendDate ? dateText(t.trendDate, long)
          : t.trendRate === null ? 'Kommer efter 3 ugers målinger' : 'Kan ikke beregnes endnu'),
      ) : null,
      t.advice ? h('p', { class: 'advice' }, t.advice) : null,
    ),
    h('section', { class: 'card' },
      h('h3', {}, 'Hvad skal der til'),
      h('dl', {},
        row('Træning', `${state.profile.daysPerWeek} pas à ${state.profile.minutes} min om ugen`),
        row('Protein', `${target.proteinG} g om dagen`),
        row('Energi', `${target.kcal} kcal om dagen`),
        t.rateMin ? row('Sikkert tempo', `${num(t.rateMin, 2)}–${num(t.rateMax, 2)} kg om ugen`) : null,
        row('Forventet tid', t.earliest ? `${dateText(t.earliest, { month: 'short', year: 'numeric' })} – ${dateText(t.latest, { month: 'short', year: 'numeric' })}`
          : t.status === 'reached' ? 'Du er der' : 'Synlige forandringer efter ca. 8–12 uger'),
      ),
      h('p', { class: 'muted small' }, 'Datoerne er skøn, ikke løfter. Søvn, stress og væske flytter vægten fra dag til dag.'),
    ),
    !t.hasTarget || strengthTrend(state.sessions, (id) => usesWeight(exerciseById(id))).points.length >= 2 ? strengthCard(state) : null,
  );
}
