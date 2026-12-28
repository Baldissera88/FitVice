// First-run setup, one question group per screen.

import { h, parseNum, toast } from '../ui.js';
import { fields, field, newProfile, validate } from '../fields.js';
import { buildProgram } from '../program.js';
import { isoDate } from '../nutrition.js';

export function onboarding(ctx) {
  const p = newProfile();
  let weight = null;
  let index = 0;

  const steps = () => [
    { title: 'Velkommen til FitVice', intro: 'En træningslogbog der tilpasser sig dig. Først lidt om dig.', body: () => [fields.name(p), fields.sex(p)], check: ['name'] },
    {
      title: 'Din krop', intro: 'Bruges til at beregne energi, protein og tidslinje.',
      body: () => [fields.birthYear(p), fields.height(p), field('Vægt i dag (kg)', h('input', {
        type: 'text', inputmode: 'decimal', name: 'weight', autocomplete: 'off', value: weight ?? '',
        oninput: (e) => { weight = parseNum(e.target.value); },
      }))],
      check: ['birthYear', 'heightCm', 'weight'],
    },
    { title: 'Hvad vil du opnå?', body: () => [fields.goal(p)] },
    { title: 'Din erfaring', body: () => [fields.experience(p)] },
    { title: 'Din uge', intro: 'Du kan altid ændre det. Misser du en dag, fortsætter rækken bare.', body: () => [fields.days(p), fields.minutes(p)] },
    { title: 'Dine steder', body: () => [fields.places(p)], check: ['places'] },
    ...(p.equipment.homeGear ? [{ title: 'Dit udstyr', body: () => [fields.homeItems(p)], check: ['homeItems'] }] : []),
    { title: 'Et vægtmål?', intro: 'Spring over hvis du hellere vil måle på spejl, styrke og tøj.', body: () => [fields.target(p)], check: ['targetWeightKg'] },
  ];

  const root = h('div', { class: 'onboarding' });

  async function next() {
    const all = steps();
    const error = validate({ ...p, weight }, all[index].check || []);
    if (error) { toast(error); return; }
    document.getElementById('toast').classList.remove('show');
    if (index < all.length - 1) { index += 1; draw(); return; }
    ctx.state.profile = p;
    ctx.state.weights = [{ date: isoDate(), kg: weight }];
    ctx.state.program = buildProgram(p);
    await ctx.save();
    ctx.go('today');
  }

  function draw() {
    const all = steps();
    const step = all[index];
    const progress = h('i');
    progress.style.width = `${((index + 1) / all.length) * 100}%`;
    root.replaceChildren(
      h('div', { class: 'bar thin', role: 'progressbar', 'aria-label': `Trin ${index + 1} af ${all.length}` }, progress),
      h('h1', { tabindex: '-1' }, step.title),
      step.intro ? h('p', { class: 'muted' }, step.intro) : '',
      h('form', { onsubmit: (e) => { e.preventDefault(); next(); }, novalidate: true },
        step.body(),
        h('div', { class: 'row nav' },
          index > 0 ? h('button', { type: 'button', class: 'btn', onclick: () => { index -= 1; draw(); } }, 'Tilbage') : null,
          h('button', { type: 'submit', class: 'btn primary grow' }, index === all.length - 1 ? 'Byg mit program' : 'Næste'),
        ),
      ),
    );
    window.scrollTo(0, 0);
  }

  draw();
  return root;
}
