// Profile form controls shared by onboarding and settings. Each edits `p` in place.

import { h, parseNum, num } from './ui.js';
import { PLACES, GEAR_NAMES } from './program.js';

export const GOALS = [
  ['recomp', 'Tab fedt og byg muskler', 'Recomposition: roligt underskud og højt protein'],
  ['fatloss', 'Tab fedt', 'Større underskud, bevar musklerne'],
  ['muscle', 'Byg muskler', 'Lille overskud og mere volumen'],
  ['health', 'Sundhed og form', 'Stærk og i gang uden stram kost'],
];
const EXPERIENCE = [
  ['new', 'Ny', 'Under 6 måneders styrketræning'],
  ['some', 'Lidt øvet', 'Jeg kender de fleste øvelser'],
  ['trained', 'Øvet', 'Flere års regelmæssig træning'],
];
const PLACE_LABELS = { gym: 'Fitnesscenter', homeGear: 'Hjemme med udstyr', bodyweight: 'Hjemme med kropsvægt', running: 'Løb/udendørs' };

export function field(label, control, hint) {
  return h('label', { class: 'field' }, h('span', { class: 'label' }, label), control, hint ? h('span', { class: 'hint' }, hint) : null);
}

function choices(name, options, selected, onPick, { multi = false } = {}) {
  return h('div', { class: 'choices' }, options.map(([value, label, hint]) => h('label', { class: 'choice' },
    h('input', {
      type: multi ? 'checkbox' : 'radio', name, value,
      checked: multi ? !!selected[value] : selected === value,
      onchange: (e) => onPick(value, e.target.checked),
    }),
    h('span', {}, h('strong', {}, label), hint ? h('small', {}, hint) : null),
  )));
}

const group = (label, control) => h('fieldset', { class: 'field' }, h('legend', { class: 'label' }, label), control);

function numberInput(p, key, attrs) {
  return h('input', {
    type: 'text', inputmode: 'decimal', autocomplete: 'off', name: key, ...attrs,
    value: p[key] != null ? num(p[key]) : '',
    oninput: (e) => { p[key] = parseNum(e.target.value); },
  });
}

export function stepper(value, { min, max, step = 1, label, onChange }) {
  let current = value;
  const out = h('output', { 'aria-live': 'polite' }, num(current));
  const set = (next) => {
    current = Math.min(max, Math.max(min, next));
    out.textContent = num(current);
    onChange(current);
  };
  return h('div', { class: 'stepper' },
    h('button', { type: 'button', class: 'step', 'aria-label': `Færre ${label}`, onclick: () => set(current - step) }, '−'),
    out,
    h('button', { type: 'button', class: 'step', 'aria-label': `Flere ${label}`, onclick: () => set(current + step) }, '+'),
  );
}

export const fields = {
  name: (p) => field('Navn', h('input', {
    type: 'text', name: 'name', autocomplete: 'off', maxlength: 40, value: p.name || '',
    oninput: (e) => { p.name = e.target.value.trim(); },
  })),
  sex: (p) => group('Køn (til energiberegning)', choices('sex', [['m', 'Mand'], ['f', 'Kvinde']], p.sex, (v) => { p.sex = v; })),
  birthYear: (p) => field('Fødselsår', numberInput(p, 'birthYear', { inputmode: 'numeric', placeholder: 'fx 1988', maxlength: 4 })),
  height: (p) => field('Højde i cm', numberInput(p, 'heightCm', { placeholder: 'fx 180' })),
  goal: (p) => group('Dit mål', choices('goal', GOALS, p.goal, (v) => { p.goal = v; })),
  experience: (p) => group('Erfaring', choices('experience', EXPERIENCE, p.experience, (v) => { p.experience = v; })),
  days: (p) => h('div', { class: 'field' }, h('span', { class: 'label' }, 'Træningsdage om ugen'),
    stepper(p.daysPerWeek, { min: 1, max: 7, label: 'dage', onChange: (v) => { p.daysPerWeek = v; } })),
  minutes: (p) => group('Minutter pr. pas', h('div', { class: 'segments' }, [30, 45, 60, 75, 90].map((m) => h('label', {},
    h('input', { type: 'radio', name: 'minutes', value: m, checked: p.minutes === m, onchange: () => { p.minutes = m; } }),
    h('span', {}, String(m)),
  )))),
  places: (p, onChange) => group('Hvor træner du? Vælg gerne flere', choices(
    'places', Object.keys(PLACES).map((k) => [k, PLACE_LABELS[k]]), p.equipment,
    (v, on) => { p.equipment[v] = on; onChange?.(); }, { multi: true },
  )),
  homeItems: (p) => group('Udstyr derhjemme', choices(
    'homeItems', Object.entries(GEAR_NAMES), p.homeItems, (v, on) => { p.homeItems[v] = on; }, { multi: true },
  )),
  target: (p) => field('Målvægt i kg (valgfri)', numberInput(p, 'targetWeightKg', { placeholder: 'Lad stå tom hvis ingen' })),
};

export function newProfile() {
  return {
    name: '', sex: 'm', birthYear: null, heightCm: null, goal: 'recomp', experience: 'some', daysPerWeek: 3, minutes: 60,
    equipment: { gym: false, homeGear: false, bodyweight: false, running: false },
    homeItems: { dumbbells: false, barbell: false, bench: false, pullupBar: false, bands: false, kettlebell: false },
    targetWeightKg: null,
  };
}

/** Returns a Danish error message, or null when the given keys are valid. */
export function validate(p, keys) {
  const year = new Date().getFullYear();
  const rules = {
    name: () => !p.name && 'Skriv dit navn.',
    birthYear: () => !(p.birthYear >= year - 100 && p.birthYear <= year - 13) && 'Skriv et fødselsår, fx 1988.',
    heightCm: () => !(p.heightCm >= 120 && p.heightCm <= 230) && 'Skriv højden i cm, fx 180.',
    weight: () => !(p.weight >= 35 && p.weight <= 300) && 'Skriv vægten i kg, fx 82,5.',
    places: () => !Object.values(p.equipment).some(Boolean) && 'Vælg mindst ét træningssted.',
    homeItems: () => p.equipment.homeGear && !Object.values(p.homeItems).some(Boolean) && 'Vælg mindst ét stykke udstyr.',
    targetWeightKg: () => p.targetWeightKg != null && !(p.targetWeightKg >= 35 && p.targetWeightKg <= 300) && 'Målvægten skal være mellem 35 og 300 kg.',
  };
  for (const key of keys) {
    const message = rules[key]?.();
    if (message) return message;
  }
  return null;
}
