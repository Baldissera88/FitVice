// Food: daily targets, logging for the last 14 days, saved meals and common protein sources.

import { h, num, parseNum, toast, ring, bar, dateText, uid, confirmDialog } from '../ui.js';
import { isoDate, addDays } from '../nutrition.js';
import { dailyTargets } from '../context.js';

// Name, portion, grams of protein, kcal (typical values).
const SOURCES = [
  ['Skyr, naturel', '200 g', 22, 130],
  ['Hytteost', '200 g', 25, 180],
  ['Kyllingebryst, tilberedt', '150 g', 45, 230],
  ['Æg', '2 stk.', 13, 150],
  ['Tun i vand', '1 dåse (120 g)', 29, 130],
  ['Rugbrød med makrel i tomat', '2 skiver', 20, 370],
  ['Proteinpulver', '1 måleske (30 g)', 23, 115],
  ['Linser, kogte', '200 g', 18, 230],
  ['Hakket oksekød 4–7 %', '150 g råt', 31, 210],
];

const view = { date: null };
let lastAdd = null;

const emptyDay = () => ({ proteinG: 0, kcal: 0 });

/** The line under the target that says where the number comes from. */
export function sourceLine(target) {
  return target.source === 'adaptive'
    ? `Beregnet ud fra din vægtkurve og ${target.basedOnDays} hele dage.`
    : `Beregnet ud fra formel, indtil der er 10 hele dage${target.basedOnDays >= 10 ? ' og nok vejninger' : ''}.`;
}

export function food(ctx) {
  const { state } = ctx;
  const today = isoDate();
  if (!view.date || view.date > today || view.date < addDays(today, -13)) view.date = today;
  const date = view.date;
  const isToday = date === today;
  const target = dailyTargets(state);
  const day = state.food.days[date] || emptyDay();

  async function add(proteinG, kcal) {
    const now = state.food.days[date] || emptyDay();
    state.food.days[date] = { ...now, proteinG: Math.max(0, now.proteinG + proteinG), kcal: Math.max(0, now.kcal + kcal) };
    lastAdd = { date, proteinG, kcal };
    await ctx.save();
    ctx.render();
  }

  const numberInput = (name, label, placeholder) => h('input', { type: 'text', inputmode: 'numeric', name, autocomplete: 'off', 'aria-label': label, placeholder });
  const protein = numberInput('protein', 'Protein i gram', 'g protein');
  const kcal = numberInput('kcal', 'Kalorier', 'kcal');
  const meals = state.food.meals;
  const mealName = h('input', { type: 'text', name: 'meal-name', autocomplete: 'off', maxlength: 40, 'aria-label': 'Navn på måltid', placeholder: 'Navn, fx havregrød' });
  const mealProtein = numberInput('meal-protein', 'Måltidets protein i gram', 'g protein');
  const mealKcal = numberInput('meal-kcal', 'Måltidets kalorier', 'kcal');

  const week = [6, 5, 4, 3, 2, 1, 0].map((n) => {
    const d = addDays(today, -n);
    return { date: d, ...(state.food.days[d] || emptyDay()) };
  });
  const weekMax = Math.max(target.proteinG, ...week.map((d) => d.proteinG));

  return h('div', {},
    h('h1', {}, 'Kost'),
    h('section', { class: 'card' },
      h('label', { class: 'field' }, h('span', { class: 'label' }, 'Dag'), h('select', {
        name: 'food-day', value: date, onchange: (e) => { view.date = e.target.value; ctx.render(); },
      }, Array.from({ length: 14 }, (_, n) => {
        const d = addDays(today, -n);
        const label = n === 0 ? 'I dag' : n === 1 ? 'I går' : dateText(d, { weekday: 'short', day: 'numeric', month: 'short' });
        return h('option', { value: d }, `${label}${state.food.days[d]?.complete ? ' ✓' : ''}`);
      }))),
      h('div', { class: 'row around' },
        ring(day.proteinG, target.proteinG, `${day.proteinG} g`, `af ${target.proteinG} g protein`),
        ring(day.kcal, target.kcal, String(day.kcal), `af ${target.kcal} kcal`),
      ),
      h('div', { class: 'row quick' }, [10, 20, 30].map((g) => h('button', { type: 'button', class: 'btn grow', onclick: () => add(g, 0) }, `+${g} g protein`))),
      h('form', {
        class: 'row', novalidate: true,
        onsubmit: (e) => {
          e.preventDefault();
          const g = parseNum(protein.value);
          const k = parseNum(kcal.value);
          if (!(g > 0 && g <= 500) && !(k > 0 && k <= 10000)) { toast('Skriv gram protein eller antal kalorier.'); return; }
          add(g > 0 && g <= 500 ? Math.round(g) : 0, k > 0 && k <= 10000 ? Math.round(k) : 0);
        },
      }, protein, kcal, h('button', { type: 'submit', class: 'btn' }, 'Læg til')),
      lastAdd?.date === date ? h('button', {
        type: 'button', class: 'btn quiet',
        onclick: async () => { const undo = lastAdd; await add(-undo.proteinG, -undo.kcal); lastAdd = null; ctx.render(); },
      }, 'Fortryd sidste') : null,
      h('label', { class: 'choice complete' },
        h('input', {
          type: 'checkbox', name: 'complete', checked: !!day.complete,
          onchange: async (e) => {
            state.food.days[date] = { ...day, complete: e.target.checked };
            await ctx.save();
            ctx.render();
          },
        }),
        h('span', {}, h('strong', {}, 'Dagen er færdig'), h('small', {}, `Sæt kryds, når alt er skrevet ind${isToday ? ' for i dag' : ''}. Kun hele dage bruges til at beregne dit forbrug.`)),
      ),
      target.note ? h('p', { class: 'note' }, target.note) : null,
      target.floorUsed ? h('p', { class: 'note' }, `Kalorierne er sat til minimum ${target.floor} kcal. Lavere anbefales ikke uden faglig vejledning.`) : null,
      h('p', { class: 'muted small source' }, `Forbrug ca. ${target.tdee} kcal om dagen. ${sourceLine(target)}`),
    ),
    h('section', { class: 'card' },
      h('h3', {}, 'Gemte måltider'),
      meals.length ? h('ul', { class: 'sources' }, meals.map((meal) => h('li', { class: 'meal' },
        h('button', { type: 'button', onclick: async () => { await add(meal.proteinG, meal.kcal); toast(`${meal.name}: +${meal.proteinG} g protein, +${meal.kcal} kcal`); } },
          h('span', {}, h('strong', {}, meal.name), h('small', {}, `${meal.kcal} kcal`)), h('span', { class: 'numbers' }, `${meal.proteinG} g`)),
        h('button', {
          type: 'button', class: 'btn small quiet', 'aria-label': `Slet måltidet ${meal.name}`,
          onclick: async () => {
            if (!(await confirmDialog('Slet måltid?', meal.name, 'Slet', 'danger'))) return;
            state.food.meals = meals.filter((m) => m !== meal);
            await ctx.save();
            ctx.render();
          },
        }, '×'),
      ))) : h('p', { class: 'muted small' }, 'Gem det, du spiser tit, og læg det til med ét tryk.'),
      h('details', { class: 'new-meal' }, h('summary', {}, 'Nyt måltid'),
        h('form', {
          novalidate: true,
          onsubmit: async (e) => {
            e.preventDefault();
            const name = mealName.value.trim();
            const g = parseNum(mealProtein.value) ?? 0;
            const k = parseNum(mealKcal.value) ?? 0;
            if (!name || !(g >= 0 && g <= 500) || !(k >= 0 && k <= 10000) || !(g + k > 0)) { toast('Skriv navn og protein eller kalorier.'); return; }
            meals.push({ id: uid(), name, proteinG: Math.round(g), kcal: Math.round(k) });
            await ctx.save();
            ctx.render();
          },
        }, mealName, h('div', { class: 'row' }, mealProtein, mealKcal), h('button', { type: 'submit', class: 'btn' }, 'Gem måltid')),
      ),
    ),
    h('section', { class: 'card' },
      h('h3', {}, 'Proteinkilder'),
      h('p', { class: 'muted small' }, 'Tryk for at lægge en portion til. Tallene er omtrentlige.'),
      h('ul', { class: 'sources' }, SOURCES.map(([name, portion, g, k]) => h('li', {}, h('button', {
        type: 'button', onclick: async () => { await add(g, k); toast(`${name}: +${g} g protein, +${k} kcal`); },
      }, h('span', {}, h('strong', {}, name), h('small', {}, `${portion} · ${k} kcal`)), h('span', { class: 'numbers' }, `${g} g`))))),
    ),
    h('section', { class: 'card' },
      h('h3', {}, 'Protein de sidste 7 dage'),
      h('ul', { class: 'week' }, week.map((d) => h('li', {},
        h('span', {}, dateText(d.date, { weekday: 'short' })),
        bar(d.proteinG, weekMax, d.proteinG >= target.proteinG ? 'done' : ''),
        h('span', { class: 'numbers' }, d.proteinG ? `${num(d.proteinG, 0)} g` : '–'),
      ))),
    ),
  );
}
