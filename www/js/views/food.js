// Food: daily targets, quick logging, common Danish protein sources, last week.

import { h, num, parseNum, toast, ring, bar, dateText } from '../ui.js';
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

let lastAdd = null;

export function food(ctx) {
  const { state } = ctx;
  const today = isoDate();
  const target = dailyTargets(state);
  const day = state.food.days[today] || { proteinG: 0, kcal: 0 };

  async function add(proteinG, kcal) {
    const now = state.food.days[today] || { proteinG: 0, kcal: 0 };
    state.food.days[today] = { proteinG: Math.max(0, now.proteinG + proteinG), kcal: Math.max(0, now.kcal + kcal) };
    lastAdd = { date: today, proteinG, kcal };
    await ctx.save();
    ctx.render();
  }

  const kcalInput = h('input', { type: 'text', inputmode: 'numeric', name: 'kcal', autocomplete: 'off', 'aria-label': 'Kalorier', placeholder: 'kcal' });
  const week = [6, 5, 4, 3, 2, 1, 0].map((n) => {
    const date = addDays(today, -n);
    return { date, ...(state.food.days[date] || { proteinG: 0, kcal: 0 }) };
  });
  const weekMax = Math.max(target.proteinG, ...week.map((d) => d.proteinG));

  return h('div', {},
    h('h1', {}, 'Kost'),
    h('section', { class: 'card' },
      h('div', { class: 'row around' },
        ring(day.proteinG, target.proteinG, `${day.proteinG} g`, `af ${target.proteinG} g protein`),
        ring(day.kcal, target.kcal, String(day.kcal), `af ${target.kcal} kcal`),
      ),
      h('div', { class: 'row quick' }, [10, 20, 30].map((g) => h('button', { type: 'button', class: 'btn grow', onclick: () => add(g, 0) }, `+${g} g protein`))),
      h('form', {
        class: 'row', novalidate: true,
        onsubmit: (e) => {
          e.preventDefault();
          const kcal = parseNum(kcalInput.value);
          if (!(kcal > 0 && kcal <= 10000)) { toast('Skriv et antal kalorier.'); return; }
          add(0, Math.round(kcal));
        },
      }, kcalInput, h('button', { type: 'submit', class: 'btn' }, 'Læg kcal til')),
      lastAdd?.date === today ? h('button', {
        type: 'button', class: 'btn quiet',
        onclick: async () => { const undo = lastAdd; await add(-undo.proteinG, -undo.kcal); lastAdd = null; ctx.render(); },
      }, 'Fortryd sidste') : null,
      target.floorUsed ? h('p', { class: 'note' }, `Kalorierne er sat til minimum ${target.floor} kcal. Lavere anbefales ikke uden faglig vejledning.`) : null,
      h('p', { class: 'muted small' }, `Beregnet ud fra hvilestofskifte ca. ${target.bmr} kcal og forbrug ca. ${target.tdee} kcal om dagen. Juster efter din vægtkurve.`),
    ),
    h('section', { class: 'card' },
      h('h3', {}, 'Proteinkilder'),
      h('p', { class: 'muted small' }, 'Tryk for at lægge en portion til. Tallene er omtrentlige.'),
      h('ul', { class: 'sources' }, SOURCES.map(([name, portion, g, kcal]) => h('li', {}, h('button', {
        type: 'button', onclick: async () => { await add(g, kcal); toast(`${name}: +${g} g protein, +${kcal} kcal`); },
      }, h('span', {}, h('strong', {}, name), h('small', {}, `${portion} · ${kcal} kcal`)), h('span', { class: 'numbers' }, `${g} g`))))),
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
