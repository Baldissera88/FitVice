// Program: the rolling queue of sessions, editing, weekly volume and photo priorities.

import { h, num, toast, uid, confirmDialog } from '../ui.js';
import {
  buildProgram, carryQueue, weeklySetsPerMuscle, estimateMinutes, volumeBand, alternatives, gearForPlace, primaryPlace,
  exerciseById, repRange, hasGear, EXERCISES, MUSCLES, MUSCLE_NAMES,
} from '../program.js';
import { swapItem, changeSets, removeItem, addItem, moveItem, resetDay } from '../edits.js';
import { isoDate } from '../nutrition.js';
import { stepper } from '../fields.js';
import { exLink, pickExercise } from './shared.js';

const view = { editing: null };

/** Notes an automatic change, so the weekly review can list it. */
export function logChange(state, text) {
  state.changeLog = [...(state.changeLog || []), { date: isoDate(), text }].slice(-40);
}

/** Rebuilds from the profile and the user's own edits, keeping the place in the queue. */
export async function rebuild(ctx, priority = ctx.state.program?.priority || {}) {
  const { state } = ctx;
  state.program = carryQueue(state.program, buildProgram(state.profile, priority, undefined, state.custom));
  await ctx.save();
}

export const exerciseLine = (item) => {
  const ex = exerciseById(item.exId);
  const { repMin, repMax } = repRange(item, ex);
  return h('li', {}, exLink(item.exId), h('span', { class: 'numbers' }, `${item.sets} × ${repMin}–${repMax}${ex.timed ? ' s' : ''}`));
};

/** What the priorities really gave, and what paid for them. */
export function priorityLines(program) {
  const lines = Object.keys(program.priority || {}).map((m) => {
    const got = program.priorityGranted?.[m];
    if (got === undefined) return `${MUSCLE_NAMES[m]} +${program.priority[m]} sæt ønsket`;
    return got ? `${MUSCLE_NAMES[m]} +${got} sæt` : `${MUSCLE_NAMES[m]}: der var ikke plads. Længere eller flere pas giver plads.`;
  });
  const paid = (program.tradeoffs || []).map((t) => `${MUSCLE_NAMES[t.muscle].toLowerCase()} ${t.from} → ${t.to}`);
  if (program.restShortened) lines.push('Pauserne er kortet lidt ned nogle dage, så der er plads.');
  return { lines, paid: paid.length ? `Taget fra: ${paid.join(', ')}` : null };
}

function priorityCard(ctx) {
  const { program } = ctx.state;
  const entries = Object.entries(program.priority || {});
  if (!entries.length) return null;
  const { lines, paid } = priorityLines(program);
  return h('section', { class: 'card priority' },
    h('h3', {}, 'Prioriteret fra dine billeder'),
    h('ul', {}, lines.map((line) => h('li', {}, line))),
    paid ? h('p', { class: 'muted small' }, paid) : null,
    h('div', { class: 'row wrap' }, entries.map(([muscle]) => h('button', {
      type: 'button', class: 'chip', 'aria-label': `Fjern prioritet på ${MUSCLE_NAMES[muscle]}`,
      onclick: async () => {
        const rest = { ...program.priority };
        delete rest[muscle];
        await rebuild(ctx, rest);
        ctx.render();
      },
    }, MUSCLE_NAMES[muscle], h('span', { 'aria-hidden': 'true' }, '×')))),
  );
}

async function changed(ctx) {
  await ctx.save();
  ctx.render();
}

function editor(ctx, day, index) {
  const { state } = ctx;
  const place = primaryPlace(state.profile);
  const gear = gearForPlace(state.profile, place);
  const taken = () => day.items.map((i) => i.exId);
  const icon = (label, text, onclick, disabled = false) => h('button', { type: 'button', class: 'btn small', 'aria-label': label, disabled, onclick }, text);

  return h('div', { class: 'editor' },
    day.items.map((item, i) => {
      const name = exerciseById(item.exId).name;
      return h('div', { class: 'edit-item' },
        h('p', {}, h('strong', {}, name), h('span', { class: 'muted small' }, ` · ${MUSCLE_NAMES[item.slot.muscle]}`)),
        h('div', { class: 'edit-tools' },
          icon(`Flyt ${name} op`, '↑', () => { moveItem(state.custom, day, item, -1); changed(ctx); }, i === 0),
          icon(`Flyt ${name} ned`, '↓', () => { moveItem(state.custom, day, item, 1); changed(ctx); }, i === day.items.length - 1),
          item.slot.mobility ? null : [
            icon(`Færre sæt: ${name}`, '−', () => { changeSets(state.custom, item, -1); changed(ctx); }, item.sets <= 1),
            h('span', { class: 'numbers count' }, `${item.sets} sæt`),
            icon(`Flere sæt: ${name}`, '+', () => { changeSets(state.custom, item, 1); changed(ctx); }, item.sets >= 8),
          ],
          icon(`Byt ${name}`, 'Byt', async () => {
            const options = alternatives(item.slot, gear, item.exId).filter((e) => !taken().includes(e.id));
            if (!options.length) { toast('Der er ingen andre øvelser til dette sted.'); return; }
            const picked = await pickExercise('Byt øvelse', options);
            if (!picked) return;
            swapItem(state.program, state.custom, day, item, picked, place);
            changed(ctx);
          }),
          icon(`Fjern ${name}`, '×', () => {
            if (day.items.length === 1) { toast('Et pas skal have mindst én øvelse.'); return; }
            removeItem(state.custom, day, item);
            changed(ctx);
          }),
        ),
      );
    }),
    h('div', { class: 'row wrap' },
      h('button', {
        type: 'button', class: 'btn',
        onclick: async () => {
          const options = EXERCISES.filter((e) => !e.mobility && hasGear(e, gear) && !taken().includes(e.id))
            .sort((a, b) => MUSCLES.indexOf(a.muscle) - MUSCLES.indexOf(b.muscle))
            .map((e) => ({ id: e.id, name: `${MUSCLE_NAMES[e.muscle]}: ${e.name}` }));
          const picked = await pickExercise('Tilføj øvelse', options);
          if (!picked) return;
          addItem(state.custom, day, picked, state.profile.goal, uid());
          changed(ctx);
        },
      }, 'Tilføj øvelse'),
      h('button', {
        type: 'button', class: 'btn quiet',
        onclick: async () => {
          if (!(await confirmDialog('Nulstil dagen?', 'Dine ændringer på denne dag fjernes, og appens forslag vender tilbage.', 'Nulstil'))) return;
          resetDay(state.profile, state.program, state.custom, index);
          changed(ctx);
        },
      }, 'Nulstil dagen'),
    ),
  );
}

function dayCard(ctx, day, i) {
  const next = i === ctx.state.program.nextIndex;
  const editing = view.editing === day.id;
  return h('section', { class: `card day${next ? ' next' : ''}` },
    h('div', { class: 'row between' },
      h('p', { class: 'eyebrow' }, next ? `Pas ${i + 1} · næste` : `Pas ${i + 1}`),
      h('button', {
        type: 'button', class: 'btn small', 'aria-expanded': String(editing), 'aria-label': editing ? `Færdig med ${day.name}` : `Rediger ${day.name}`,
        onclick: () => { view.editing = editing ? null : day.id; ctx.render(); },
      }, editing ? 'Færdig' : 'Rediger'),
    ),
    h('h2', {}, day.name),
    h('p', { class: 'muted' }, `${day.focus} · ca. ${estimateMinutes(day)} min`),
    editing ? editor(ctx, day, i) : h('ul', { class: 'exercises' }, day.items.map(exerciseLine)),
    day.run ? h('p', { class: 'run-note' }, `${day.run.walk ? 'Gang eller let løb' : 'Løb'} ${day.run.minutes} min${day.run.optional ? ' (valgfrit)' : ''}`) : null,
  );
}

function volumeCard(ctx) {
  const { program, profile } = ctx.state;
  const direct = weeklySetsPerMuscle(program);
  const all = weeklySetsPerMuscle(program, { indirect: true });
  const max = Math.max(1, ...MUSCLES.map((m) => Math.max(all[m], volumeBand(profile.experience, m)[1])));
  const part = (cls, from, to) => {
    const node = h('i', { class: cls });
    node.style.left = `${(from / max) * 100}%`;
    node.style.width = `${((to - from) / max) * 100}%`;
    return node;
  };
  return h('section', { class: 'card' },
    h('h3', {}, 'Sæt pr. muskel om ugen'),
    h('ul', { class: 'volume' }, MUSCLES.map((m) => {
      const [low, high] = volumeBand(profile.experience, m);
      return h('li', { 'aria-label': `${MUSCLE_NAMES[m]}: ${direct[m]} direkte, ${num(all[m] - direct[m])} indirekte, mål ${low} til ${high}` },
        h('span', {}, MUSCLE_NAMES[m]),
        h('span', { class: 'band-bar' }, part('band', low, high), part('direct', 0, direct[m]), part('indirect', direct[m], all[m])),
        h('span', { class: 'numbers' }, String(direct[m])));
    })),
    h('p', { class: 'legend' }, h('span', { class: 'key trend' }, 'Direkte'), h('span', { class: 'key indirect' }, 'Indirekte (halve sæt)'),
      h('span', { class: 'key band' }, 'Målområde for dit niveau')),
  );
}

export function program(ctx) {
  const { state } = ctx;
  const current = state.program;
  return h('div', {},
    h('h1', {}, 'Program'),
    h('p', { class: 'muted' }, 'Passene kører i rækkefølge. Misser du en dag, tager du bare det næste.'),
    h('a', { class: 'btn history-link', href: '#history' }, 'Historik'),
    h('section', { class: 'card' },
      h('div', { class: 'row between' },
        h('h3', {}, 'Dage om ugen'),
        stepper(state.profile.daysPerWeek, {
          min: 1, max: 7, label: 'dage',
          onChange: async (v) => {
            if (v === state.profile.daysPerWeek) return;
            state.profile.daysPerWeek = v;
            logChange(state, `Programmet blev bygget om til ${v} ${v === 1 ? 'dag' : 'dage'} om ugen.`);
            await rebuild(ctx);
            toast(`Programmet er bygget om til ${v} ${v === 1 ? 'dag' : 'dage'}.`);
            ctx.render();
          },
        }),
      ),
      h('button', { type: 'button', class: 'btn', onclick: async () => { await rebuild(ctx); toast('Programmet er bygget om.'); ctx.render(); } }, 'Byg om'),
    ),
    priorityCard(ctx),
    current.days.map((day, i) => dayCard(ctx, day, i)),
    volumeCard(ctx),
  );
}
