// Today: next session, week progress, weight, protein and timeline.

import { h, num, parseNum, toast, dialog, dateText, bar } from '../ui.js';
import { estimateMinutes, exerciseById, repRange, enabledPlaces, PLACES, buildProgram } from '../program.js';
import { activeSession, doneThisWeek, dailyTargets, latestWeight, logWeight, timeline } from '../context.js';
import { isoDate } from '../nutrition.js';
import { startSession } from './session.js';

export function weightForm(ctx, after) {
  const input = h('input', { type: 'text', inputmode: 'decimal', autocomplete: 'off', 'aria-label': 'Vægt i kg', name: 'kg', placeholder: num(latestWeight(ctx.state)) });
  return h('form', {
    class: 'row', novalidate: true,
    onsubmit: async (e) => {
      e.preventDefault();
      const kg = parseNum(input.value);
      if (!(kg >= 35 && kg <= 300)) { toast('Skriv vægten i kg, fx 82,5.'); return; }
      await logWeight(ctx, kg);
      toast(`Vægt gemt: ${num(kg)} kg`);
      after();
    },
  }, input, h('button', { class: 'btn', type: 'submit' }, 'Gem vægt'));
}

async function pickPlace(ctx) {
  const places = enabledPlaces(ctx.state.profile);
  if (places.length === 1) return places[0];
  return dialog({
    title: 'Hvor træner du i dag?',
    body: (close) => h('div', { class: 'stack' }, places.map((p) => h('button', { type: 'button', class: 'btn big', onclick: () => close(p) }, PLACES[p]))),
    actions: [{ label: 'Annuller', value: null }],
  });
}

export const exerciseLine = (item) => {
  const ex = exerciseById(item.exId);
  const { repMin, repMax } = repRange(item, ex);
  return h('li', {}, h('span', {}, ex.name), h('span', { class: 'numbers' }, `${item.sets} × ${repMin}–${repMax}${ex.timed ? ' s' : ''}`));
};

function nextCard(ctx) {
  const { program } = ctx.state;
  const active = activeSession(ctx.state);
  if (active) {
    const done = active.sets.filter((s) => s.done).length;
    return h('section', { class: 'card hero' },
      h('p', { class: 'eyebrow' }, 'Træning i gang'),
      h('h2', {}, active.dayName),
      h('p', { class: 'muted' }, `${done} sæt logget`),
      h('button', { type: 'button', class: 'btn primary big', onclick: () => ctx.go('session') }, 'Fortsæt træning'),
    );
  }
  const index = program.nextIndex % program.days.length;
  const day = program.days[index];
  return h('section', { class: 'card hero' },
    h('p', { class: 'eyebrow' }, `Næste pas · ${index + 1} af ${program.days.length}`),
    h('h2', {}, day.name),
    h('p', { class: 'muted' }, `${day.focus} · ca. ${estimateMinutes(day)} min`),
    h('ul', { class: 'exercises' }, day.items.map(exerciseLine)),
    day.run ? h('p', { class: 'run-note' }, `${day.run.walk ? 'Gang eller let løb' : 'Løb'} ${day.run.minutes} min${day.run.optional ? ' (valgfrit)' : ''}`) : null,
    h('button', {
      type: 'button', class: 'btn primary big',
      onclick: async () => {
        const place = await pickPlace(ctx);
        if (place) await startSession(ctx, day, place);
      },
    }, 'Start træning'),
  );
}

export function today(ctx) {
  const { state } = ctx;
  if (!state.program) {
    return h('section', { class: 'card' }, h('h2', {}, 'Intet program endnu'),
      h('p', {}, 'Byg et program ud fra din profil for at komme i gang.'),
      h('button', { type: 'button', class: 'btn primary', onclick: async () => { state.program = buildProgram(state.profile); await ctx.save(); ctx.render(); } }, 'Byg program'));
  }
  const done = doneThisWeek(state);
  const planned = state.profile.daysPerWeek;
  const target = dailyTargets(state);
  const protein = state.food.days[isoDate()]?.proteinG || 0;
  const t = timeline(state);
  const line = t.earliest
    ? `${num(t.target)} kg mellem ${dateText(t.earliest, { month: 'short', year: 'numeric' })} og ${dateText(t.latest, { month: 'short', year: 'numeric' })}`
    : t.message;

  return h('div', {},
    h('h1', {}, `Hej ${state.profile.name}`),
    nextCard(ctx),
    h('section', { class: 'card' },
      h('div', { class: 'row between' }, h('h3', {}, 'Denne uge'), h('span', { class: 'numbers' }, `${done} af ${planned} pas`)),
      h('div', { class: 'dots', role: 'img', 'aria-label': `${done} af ${planned} pas gennemført` },
        Array.from({ length: Math.max(planned, done) }, (_, i) => h('i', { class: i < done ? 'on' : '' }))),
    ),
    h('section', { class: 'card' }, h('h3', {}, 'Vægt'), weightForm(ctx, ctx.render)),
    h('a', { class: 'card link', href: '#food' },
      h('div', { class: 'row between' }, h('h3', {}, 'Protein i dag'), h('span', { class: 'numbers' }, `${protein} / ${target.proteinG} g`)),
      bar(protein, target.proteinG, protein >= target.proteinG ? 'done' : ''),
    ),
    h('a', { class: 'card link', href: '#goal' }, h('h3', {}, 'Tidslinje'), h('p', {}, line)),
  );
}
