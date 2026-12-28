// Program: the rolling queue of sessions, weekly volume and photo priorities.

import { h, toast, bar } from '../ui.js';
import { buildProgram, weeklySetsPerMuscle, estimateMinutes, MUSCLES, MUSCLE_NAMES } from '../program.js';
import { stepper } from '../fields.js';
import { exerciseLine } from './today.js';

/** Rebuilds from the profile; keeps the place in the queue when the split is unchanged. */
export async function rebuild(ctx, priority = ctx.state.program?.priority || {}) {
  const old = ctx.state.program;
  const next = buildProgram(ctx.state.profile, priority);
  if (old && old.days.map((d) => d.id).join() === next.days.map((d) => d.id).join()) next.nextIndex = old.nextIndex;
  ctx.state.program = next;
  await ctx.save();
}

export function program(ctx) {
  const { state } = ctx;
  const current = state.program;
  const sets = weeklySetsPerMuscle(current);
  const max = Math.max(1, ...Object.values(sets));
  const priority = Object.entries(current.priority || {});

  return h('div', {},
    h('h1', {}, 'Program'),
    h('p', { class: 'muted' }, 'Passene kører i rækkefølge. Misser du en dag, tager du bare det næste.'),
    h('section', { class: 'card' },
      h('div', { class: 'row between' },
        h('h3', {}, 'Dage om ugen'),
        stepper(state.profile.daysPerWeek, {
          min: 1, max: 7, label: 'dage',
          onChange: async (v) => {
            if (v === state.profile.daysPerWeek) return;
            state.profile.daysPerWeek = v;
            await rebuild(ctx);
            toast(`Programmet er bygget om til ${v} ${v === 1 ? 'dag' : 'dage'}.`);
            ctx.render();
          },
        }),
      ),
      h('button', { type: 'button', class: 'btn', onclick: async () => { await rebuild(ctx); toast('Programmet er bygget om.'); ctx.render(); } }, 'Byg om'),
    ),
    priority.length ? h('section', { class: 'card' },
      h('h3', {}, 'Prioriteret fra dine billeder'),
      h('div', { class: 'row wrap' }, priority.map(([muscle, extra]) => h('button', {
        type: 'button', class: 'chip', 'aria-label': `Fjern prioritet på ${MUSCLE_NAMES[muscle]}`,
        onclick: async () => {
          const rest = { ...current.priority };
          delete rest[muscle];
          await rebuild(ctx, rest);
          ctx.render();
        },
      }, `${MUSCLE_NAMES[muscle]} +${extra} sæt`, h('span', { 'aria-hidden': 'true' }, '×')))),
    ) : null,
    current.days.map((day, i) => h('section', { class: `card${i === current.nextIndex ? ' next' : ''}` },
      h('p', { class: 'eyebrow' }, i === current.nextIndex ? `Pas ${i + 1} · næste` : `Pas ${i + 1}`),
      h('h2', {}, day.name),
      h('p', { class: 'muted' }, `${day.focus} · ca. ${estimateMinutes(day)} min`),
      h('ul', { class: 'exercises' }, day.items.map(exerciseLine)),
      day.run ? h('p', { class: 'run-note' }, `${day.run.walk ? 'Gang eller let løb' : 'Løb'} ${day.run.minutes} min${day.run.optional ? ' (valgfrit)' : ''}`) : null,
    )),
    h('section', { class: 'card' },
      h('h3', {}, 'Sæt pr. muskel om ugen'),
      h('ul', { class: 'volume' }, MUSCLES.map((m) => h('li', {},
        h('span', {}, MUSCLE_NAMES[m]), bar(sets[m], max), h('span', { class: 'numbers' }, String(sets[m]))))),
      h('p', { class: 'muted small' }, 'Kun direkte sæt tælles. Pres og træk træner også arme.'),
    ),
  );
}
