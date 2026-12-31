// The week that passed, on one screen.

import { h, num, dateText } from '../ui.js';
import { MUSCLE_NAMES } from '../program.js';
import { weeklyReview, hasFullWeek } from '../review.js';

const signed = (n, digits = 1) => `${n > 0 ? '+' : ''}${num(n, digits)}`;

export function review(ctx) {
  const { state } = ctx;
  if (!hasFullWeek(state)) {
    return h('div', {}, h('h1', {}, 'Ugen der gik'), h('p', { class: 'empty' }, 'Kommer, når der er en hel uges tal.'));
  }
  const r = weeklyReview(state);
  const row = (label, value) => h('div', { class: 'kv' }, h('dt', {}, label), h('dd', {}, value));
  const short = { day: 'numeric', month: 'short' };
  return h('div', {},
    h('h1', {}, 'Ugen der gik'),
    h('p', { class: 'muted' }, `${dateText(r.from, short)} – ${dateText(r.to, short)}`),
    h('section', { class: `card verdict ${r.verdict.status}` },
      h('h2', {}, r.verdict.headline),
      h('p', {}, r.verdict.why),
      h('p', { class: 'advice' }, r.verdict.action),
    ),
    h('section', { class: 'card' },
      h('h3', {}, 'Tallene'),
      h('dl', {},
        row('Pas', `${r.sessionsDone} af ${r.sessionsPlanned}`),
        row('Styrke, 6 uger', r.strengthChangePct === null ? 'Ikke nok pas endnu' : `${signed(r.strengthChangePct)} %`),
        row('Trendvægt', r.trendKg === null ? 'Ingen vejninger' : `${num(r.trendKg)} kg`),
        row('Ændring pr. uge', r.weightRate === null ? 'For få vejninger' : `${signed(r.weightRate, 2)} kg`),
        row('Talje', r.waistCm === null ? 'Ikke målt' : `${num(r.waistCm)} cm${r.waistRatePer4w === null ? '' : ` (${signed(r.waistRatePer4w)} pr. 4 uger)`}`),
        row('Protein i snit', r.proteinAvg === null ? 'For få dage' : `${r.proteinAvg} af ${r.proteinTarget} g`),
      ),
    ),
    h('section', { class: 'card' },
      h('h3', {}, 'Arbejdssæt pr. muskel'),
      h('table', { class: 'muscle-table' },
        h('thead', {}, h('tr', {}, h('th', {}, 'Muskel'), h('th', {}, 'Lavet'), h('th', {}, 'Plan'), h('th', {}, 'Indirekte'))),
        h('tbody', {}, r.muscles.map((m) => h('tr', { class: m.done < m.planned ? 'short' : '' },
          h('td', {}, MUSCLE_NAMES[m.muscle]), h('td', {}, String(m.done)), h('td', {}, String(m.planned)), h('td', {}, num(m.indirect))))),
      ),
    ),
    h('section', { class: 'card' },
      h('h3', {}, 'Det har appen ændret'),
      r.changes.length ? h('ul', {}, r.changes.map((c) => h('li', {}, c))) : h('p', { class: 'muted' }, 'Ingen ændringer i denne uge.'),
    ),
  );
}
