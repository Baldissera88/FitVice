// Today: next session, the week, weight, protein, review and reminders.

import { h, num, parseNum, toast, dialog, confirmDialog, dateText, bar } from '../ui.js';
import { estimateMinutes, enabledPlaces, PLACES, buildProgram } from '../program.js';
import { activeSession, doneThisWeek, dailyTargets, latestWeight, logWeight, timeline } from '../context.js';
import { isoDate, daysBetween, isOutlier, trendSeries } from '../nutrition.js';
import { weeklyReview, hasFullWeek } from '../review.js';
import { startSession } from './session-flow.js';
import { exerciseLine } from './program.js';

/** Saves a weigh-in; a value far from the trend is confirmed first. */
export async function saveWeight(ctx, kg, date = isoDate()) {
  if (!(kg >= 35 && kg <= 300)) { toast('Skriv vægten i kg, fx 82,5.'); return false; }
  if (date > isoDate()) { toast('Datoen ligger ude i fremtiden.'); return false; }
  if (isOutlier(ctx.state.weights, date, kg)) {
    const usual = trendSeries(ctx.state.weights.filter((w) => w.date !== date)).at(-1)?.kg;
    const ok = await confirmDialog('Er vægten rigtig?', `${num(kg)} kg er mere end 4 % fra din kurve på ${num(usual)} kg.`, `Gem ${num(kg)} kg`);
    if (!ok) return false;
  }
  await logWeight(ctx, kg, date);
  toast(`Vægt gemt: ${num(kg)} kg`);
  return true;
}

export function weightForm(ctx, after, { dated = false } = {}) {
  const input = h('input', { type: 'text', inputmode: 'decimal', autocomplete: 'off', 'aria-label': 'Vægt i kg', name: 'kg', placeholder: num(latestWeight(ctx.state)) });
  const date = dated ? h('input', { type: 'date', 'aria-label': 'Dato for vejningen', name: 'weigh-date', value: isoDate(), max: isoDate() }) : null;
  return h('form', {
    class: `row weigh${dated ? ' wrap' : ''}`, novalidate: true,
    onsubmit: async (e) => {
      e.preventDefault();
      if (await saveWeight(ctx, parseNum(input.value), date?.value || isoDate())) after();
    },
  }, input, date, h('button', { class: 'btn', type: 'submit' }, 'Gem vægt'));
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

const READINESS = [['low', 'Træt'], ['normal', 'Som normalt']];
let readiness = 'normal';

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
    h('p', { class: 'label' }, 'Dagsform'),
    h('div', { class: 'segments' }, READINESS.map(([value, label]) => h('label', {},
      h('input', { type: 'radio', name: 'readiness', value, checked: readiness === value, onchange: () => { readiness = value; } }),
      h('span', {}, label)))),
    h('button', {
      type: 'button', class: 'btn primary big',
      onclick: async () => {
        const place = await pickPlace(ctx);
        if (!place) return;
        const today = readiness;
        readiness = 'normal';
        await startSession(ctx, day, place, today);
      },
    }, 'Start træning'),
  );
}

/** Quiet nudges: an old backup, or a long time since the last photos. */
function reminders(ctx) {
  const { state } = ctx;
  const today = isoDate();
  const out = [];
  const backup = state.settings.lastBackupAt;
  const firstData = [...state.weights.map((w) => w.date), ...state.sessions.map((s) => s.startedAt.slice(0, 10))].sort()[0];
  const since = backup ? isoDate(new Date(backup)) : firstData;
  if (since && daysBetween(since, today) > 14) {
    out.push(h('a', { class: 'card link reminder', href: '#settings' },
      h('p', {}, backup ? `Sidste backup er ${daysBetween(since, today)} dage gammel.` : 'Du har ikke taget backup endnu.', ' Tag en i Indstillinger.')));
  }
  const checkin = state.checkins.map((c) => c.date).sort().at(-1);
  if (checkin && daysBetween(checkin, today) > 28) {
    out.push(h('a', { class: 'card link reminder', href: '#photos' },
      h('p', {}, `Sidste billed-tjek er ${daysBetween(checkin, today)} dage gammelt. Tag et nyt for at se forskellen.`)));
  }
  return out;
}

function reviewCard(state) {
  if (!hasFullWeek(state)) return null;
  const review = weeklyReview(state);
  return h('a', { class: 'card link review-card', href: '#review' },
    h('div', { class: 'row between' }, h('h3', {}, 'Ugen der gik'), h('span', { class: 'numbers' }, `${review.sessionsDone} af ${review.sessionsPlanned} pas`)),
    h('p', { class: 'lead' }, review.verdict.headline),
    h('p', { class: 'muted small' }, review.verdict.action),
  );
}

export function today(ctx) {
  const { state } = ctx;
  if (!state.program) {
    return h('section', { class: 'card' }, h('h2', {}, 'Intet program endnu'),
      h('p', {}, 'Byg et program ud fra din profil for at komme i gang.'),
      h('button', { type: 'button', class: 'btn primary', onclick: async () => { state.program = buildProgram(state.profile, {}, undefined, state.custom); await ctx.save(); ctx.render(); } }, 'Byg program'));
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
    reviewCard(state),
    h('section', { class: 'card' },
      h('div', { class: 'row between' }, h('h3', {}, 'Denne uge'), h('span', { class: 'numbers' }, `${done} af ${planned} pas`)),
      h('div', { class: 'dots', role: 'img', 'aria-label': `${done} af ${planned} pas gennemført` },
        Array.from({ length: Math.max(planned, done) }, (_, i) => h('i', { class: i < done ? 'on' : '' }))),
      h('a', { class: 'more', href: '#history' }, 'Historik'),
    ),
    h('section', { class: 'card' }, h('h3', {}, 'Vægt'), weightForm(ctx, ctx.render)),
    h('a', { class: 'card link', href: '#food' },
      h('div', { class: 'row between' }, h('h3', {}, 'Protein i dag'), h('span', { class: 'numbers' }, `${protein} / ${target.proteinG} g`)),
      bar(protein, target.proteinG, protein >= target.proteinG ? 'done' : ''),
    ),
    h('a', { class: 'card link', href: '#goal' }, h('h3', {}, 'Tidslinje'), h('p', {}, line)),
    reminders(ctx),
  );
}
