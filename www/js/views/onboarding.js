// First-run setup, one question group per screen.

import { h, parseNum, toast, dialog, objectUrl, uid } from '../ui.js';
import { fields, field, newProfile, validate } from '../fields.js';
import { buildProgram, MUSCLE_NAMES, weeklySetsPerMuscle } from '../program.js';
import { isoDate } from '../nutrition.js';
import { downscale } from '../photos.js';
import { analyseCheckin, canApply, POSES, CoachError } from '../coach.js';
import { putPhotos } from '../store.js';
import { analysisView, priorityFrom } from './analysis.js';

export function onboarding(ctx) {
  const p = newProfile();
  let weight = null;
  let index = 0;
  const photos = {};
  let apiKey = '';
  let working = false;
  let result = null;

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
    { title: 'Dit startbillede', intro: 'Tag billeder af kroppen, så peger analysen på, hvad du skal have fokus på, ud fra billederne, din vægt, højde, alder og dit mål. Programmet bygges efter det.', photo: true },
  ];

  const root = h('div', { class: 'onboarding' });

  // ---------- Start photo and first analysis ----------

  function slot(pose) {
    const pick = async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        photos[pose] = await downscale(file);
        draw(false);
      } catch {
        toast('Billedet kunne ikke læses. Prøv et andet.');
      }
    };
    const input = (label, capture) => h('label', { class: 'btn small file' }, label, h('input', {
      type: 'file', accept: 'image/*', capture: capture ? 'environment' : null,
      'data-pose': pose, 'data-source': capture ? 'camera' : 'gallery', 'aria-label': `${label}: ${POSES[pose]}`, onchange: pick,
    }));
    return h('div', { class: 'slot' },
      h('div', { class: 'frame' }, photos[pose] ? h('img', { src: objectUrl(photos[pose]), alt: `Valgt billede, ${POSES[pose]}` }) : h('span', {}, POSES[pose])),
      input('Tag billede', true),
      input('Vælg fra galleri', false),
    );
  }

  function photoStep() {
    const key = h('input', {
      type: 'password', name: 'apiKey', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false',
      placeholder: 'sk-ant-…', value: apiKey, oninput: (e) => { apiKey = e.target.value.trim(); },
    });
    return [
      h('div', { class: 'slots' }, Object.keys(POSES).map(slot)),
      h('p', { class: 'muted small' }, 'Ét billede er nok, men forfra, fra siden og bagfra giver det bedste svar. Stå afslappet i godt lys, i tætsiddende eller let tøj.'),
      field('API-nøgle til analysen', key),
      h('p', { class: 'muted small' }, 'Analysen bruger din egen Anthropic API-nøgle, som betales efter forbrug. Nøglen og billederne gemmes kun på telefonen. Når du trykker Analysér, sendes billederne og dine tal til Anthropic.'),
    ];
  }

  /** Saves the profile, the first weight and, when there are photos, the first check-in. */
  async function saveStart(analysis) {
    const { state } = ctx;
    const poses = Object.keys(photos);
    if (poses.length) {
      const id = uid();
      const takenAt = new Date().toISOString();
      const photoIds = { front: null, side: null, back: null };
      const records = poses.map((pose) => {
        photoIds[pose] = `${id}-${pose}`;
        return { id: photoIds[pose], checkinId: id, pose, blob: photos[pose], takenAt };
      });
      await putPhotos(records);
      state.checkins.push({ id, date: isoDate(), weightKg: weight, photoIds, analysis });
    }
    state.profile = p;
    state.weights = [{ date: isoDate(), kg: weight }];
    state.program = buildProgram(p, analysis && canApply(analysis) ? priorityFrom(analysis) : {});
    if (apiKey) state.settings.apiKey = apiKey;
    if (analysis) state.settings.photoConsent = true;
    await ctx.save();
  }

  async function finish(analysis = null) {
    try {
      await saveStart(analysis);
    } catch {
      toast('Billederne kunne ikke gemmes. Er der plads på telefonen?');
      return false;
    }
    return true;
  }

  async function analyseStart() {
    if (working) return;
    if (!Object.keys(photos).length) { toast('Tag eller vælg mindst ét billede først.'); return; }
    if (!apiKey) { toast('Indtast din API-nøgle, eller spring over.'); return; }
    document.getElementById('toast').classList.remove('show');
    working = true;
    draw(false);
    try {
      const analysis = await analyseCheckin({
        profile: p, checkin: { date: isoDate(), weightKg: weight }, photos, previousAnalysis: null,
        weights: [{ date: isoDate(), kg: weight }], adherence: null, settings: { ...ctx.state.settings, apiKey },
      });
      if (await finish(analysis)) result = analysis;
    } catch (error) {
      if (!(error instanceof CoachError)) console.warn(error);
      await dialog({ title: 'Analysen lykkedes ikke', text: error instanceof CoachError ? error.message : 'Der skete en uventet fejl. Prøv igen, eller spring over.' });
    } finally {
      working = false;
      draw();
    }
  }

  async function skip() {
    if (working) return;
    if (await finish()) ctx.go('today');
  }

  function resultScreen() {
    const base = weeklySetsPerMuscle(buildProgram(p));
    const now = weeklySetsPerMuscle(ctx.state.program);
    const changed = Object.keys(now).filter((m) => now[m] !== base[m]);
    root.replaceChildren(
      h('h1', { tabindex: '-1' }, 'Dit fokus'),
      h('p', { class: 'muted' }, canApply(result)
        ? 'Ud fra dine billeder og dine tal. Programmet er bygget efter det.'
        : 'Ud fra dine billeder og dine tal. Programmet er bygget uden fokus, se hvorfor herunder.'),
      analysisView(ctx, result, { apply: false }),
      changed.length ? h('section', { class: 'card' },
        h('h3', {}, 'Det betyder i dit program'),
        h('ul', { class: 'changes' }, changed.map((m) => h('li', {}, h('span', {}, MUSCLE_NAMES[m]), h('span', { class: 'numbers' }, `${base[m]} → ${now[m]} sæt om ugen`)))),
      ) : null,
      h('div', { class: 'row nav' }, h('button', { type: 'button', class: 'btn primary grow', onclick: () => ctx.go('today') }, 'Se mit program')),
    );
    window.scrollTo(0, 0);
  }

  async function next() {
    const all = steps();
    if (all[index].photo) { analyseStart(); return; }
    const error = validate({ ...p, weight }, all[index].check || []);
    if (error) { toast(error); return; }
    document.getElementById('toast').classList.remove('show');
    index += 1;
    draw();
  }

  function draw(toTop = true) {
    if (result) { resultScreen(); return; }
    const all = steps();
    const step = all[index];
    const progress = h('i');
    progress.style.width = `${((index + 1) / all.length) * 100}%`;
    root.replaceChildren(
      h('div', { class: 'bar thin', role: 'progressbar', 'aria-label': `Trin ${index + 1} af ${all.length}` }, progress),
      h('h1', { tabindex: '-1' }, step.title),
      step.intro ? h('p', { class: 'muted' }, step.intro) : '',
      h('form', { onsubmit: (e) => { e.preventDefault(); next(); }, novalidate: true },
        step.photo ? photoStep() : step.body(),
        h('div', { class: 'row nav' },
          index > 0 ? h('button', { type: 'button', class: 'btn', disabled: working || null, onclick: () => { index -= 1; draw(); } }, 'Tilbage') : null,
          h('button', { type: 'submit', class: 'btn primary grow', disabled: working || null },
            step.photo ? (working ? 'Analyserer …' : 'Analysér og byg mit program') : 'Næste'),
        ),
        step.photo ? h('button', { type: 'button', class: 'btn skip', disabled: working || null, onclick: skip }, 'Spring over og byg uden billeder') : null,
      ),
    );
    if (toTop) window.scrollTo(0, 0);
  }

  draw();
  return root;
}
