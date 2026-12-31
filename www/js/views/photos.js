// Photo check-ins, comparison and analysis.

import { h, num, parseNum, toast, dialog, confirmDialog, objectUrl, uid, dateText } from '../ui.js';
import { downscale, compareSlider } from '../photos.js';
import { analyseCheckin, POSES, CoachError } from '../coach.js';
import { analysisView } from './analysis.js';
import { getPhoto, putPhotos, deletePhotos } from '../store.js';
import { isoDate, sessionsPerWeek } from '../nutrition.js';
import { saveWeight } from './today.js';

const TIPS = [
  'Samme sted og samme lys som sidst, gerne lys forfra',
  'Telefonen i hoftehøjde, ca. 2 meter væk',
  'Samme tidspunkt på dagen, helst om morgenen',
  'Tætsiddende eller let tøj, og stå afslappet',
];
const draft = { photos: {}, weight: '' };
const busy = new Set();
const view = { open: null, a: null, b: null, pose: 'front', side: false };

const byDate = (state) => state.checkins.slice().sort((x, y) => x.date.localeCompare(y.date) || x.id.localeCompare(y.id));

async function photoUrl(id) {
  const record = id ? await getPhoto(id) : null;
  return record ? objectUrl(record.blob) : null;
}

// ---------- New check-in ----------

function slotPicker(ctx, pose) {
  const blob = draft.photos[pose];
  const pick = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      draft.photos[pose] = await downscale(file);
      ctx.render();
    } catch {
      toast('Billedet kunne ikke læses. Prøv et andet.');
    }
  };
  const input = (label, capture) => h('label', { class: 'btn small file' }, label, h('input', {
    type: 'file', accept: 'image/*', capture: capture ? 'environment' : null,
    'data-pose': pose, 'data-source': capture ? 'camera' : 'gallery', 'aria-label': `${label}: ${POSES[pose]}`, onchange: pick,
  }));
  return h('div', { class: 'slot' },
    h('div', { class: 'frame' }, blob ? h('img', { src: objectUrl(blob), alt: `Valgt billede, ${POSES[pose]}` }) : h('span', {}, POSES[pose])),
    input('Tag billede', true),
    input('Vælg fra galleri', false),
  );
}

async function saveCheckin(ctx) {
  const poses = Object.keys(draft.photos);
  if (!poses.length) { toast('Tilføj mindst ét billede først.'); return; }
  const weight = parseNum(draft.weight);
  if (draft.weight && !(weight >= 35 && weight <= 300)) { toast('Vægten skal være mellem 35 og 300 kg.'); return; }
  const id = uid();
  const takenAt = new Date().toISOString();
  const photoIds = { front: null, side: null, back: null };
  const records = poses.map((pose) => {
    photoIds[pose] = `${id}-${pose}`;
    return { id: photoIds[pose], checkinId: id, pose, blob: draft.photos[pose], takenAt };
  });
  try {
    await putPhotos(records);
  } catch {
    toast('Billederne kunne ikke gemmes. Er der plads på telefonen?');
    return;
  }
  ctx.state.checkins.push({ id, date: isoDate(), weightKg: weight, photoIds, analysis: null });
  // A weight far from the trend is kept on the check-in, but asks before it enters the log.
  await ctx.save();
  if (weight) await saveWeight(ctx, weight);
  draft.photos = {};
  draft.weight = '';
  view.open = id;
  toast('Tjekket er gemt.');
  ctx.render();
}

// ---------- Analysis ----------

async function analyse(ctx, checkin) {
  const { state } = ctx;
  if (!state.settings.photoConsent) {
    const ok = await confirmDialog(
      'Send billeder til analyse?',
      'Billederne fra dette tjek (og fra det forrige, så de kan sammenlignes) og dine tal (alder, højde, vægt, mål) sendes til Anthropic med din egen API-nøgle. Billeder forlader kun telefonen, når du trykker Analysér.',
      'Send og analysér',
    );
    if (!ok) return;
    state.settings.photoConsent = true;
    await ctx.save();
  }
  busy.add(checkin.id);
  view.open = checkin.id;
  ctx.render();
  try {
    const photosOf = async (c) => {
      const out = {};
      for (const [pose, id] of Object.entries(c.photoIds)) {
        const record = id ? await getPhoto(id) : null;
        if (record) out[pose] = record.blob;
      }
      return out;
    };
    const all = byDate(state);
    const earlier = all.slice(0, all.findIndex((c) => c.id === checkin.id)).reverse();
    const analysed = earlier.find((c) => c.analysis);
    const pictured = earlier.find((c) => Object.values(c.photoIds).some(Boolean));
    checkin.analysis = await analyseCheckin({
      profile: state.profile, checkin, photos: await photosOf(checkin), previousAnalysis: analysed?.analysis || null,
      previous: pictured ? { date: pictured.date, photos: await photosOf(pictured) } : null,
      weights: state.weights, adherence: sessionsPerWeek(state.sessions, isoDate(), state.weights[0]?.date), settings: state.settings,
    });
    await ctx.save();
  } catch (error) {
    if (!(error instanceof CoachError)) console.warn(error);
    await dialog({ title: 'Analysen lykkedes ikke', text: error instanceof CoachError ? error.message : 'Der skete en uventet fejl. Prøv igen.' });
  } finally {
    busy.delete(checkin.id);
    if (ctx.route() === 'photos') ctx.render();
  }
}

// ---------- History and comparison ----------

async function checkinCard(ctx, checkin) {
  const { state } = ctx;
  const hasKey = !!state.settings.apiKey;
  const thumbs = await Promise.all(Object.keys(POSES).map(async (pose) => {
    const url = await photoUrl(checkin.photoIds[pose]);
    return url ? h('img', { src: url, alt: `${POSES[pose]}, ${dateText(checkin.date)}` }) : null;
  }));
  const working = busy.has(checkin.id);
  const open = view.open === checkin.id;
  return h('section', { class: 'card checkin' },
    h('div', { class: 'row between' }, h('h3', {}, dateText(checkin.date)), h('span', { class: 'numbers muted' }, checkin.weightKg ? `${num(checkin.weightKg)} kg` : '')),
    h('div', { class: 'thumbs' }, thumbs),
    h('div', { class: 'row wrap' },
      h('button', { type: 'button', class: 'btn', disabled: !hasKey || working, onclick: () => analyse(ctx, checkin) },
        working ? 'Analyserer…' : checkin.analysis ? 'Analysér igen' : 'Analysér'),
      checkin.analysis ? h('button', {
        type: 'button', class: 'btn', 'aria-expanded': String(open),
        onclick: () => { view.open = open ? null : checkin.id; ctx.render(); },
      }, open ? 'Skjul analyse' : 'Se analyse') : null,
      h('button', {
        type: 'button', class: 'btn quiet danger-text',
        onclick: async () => {
          if (!(await confirmDialog('Slet tjek?', `Billederne fra ${dateText(checkin.date)} slettes og kan ikke gendannes.`, 'Slet', 'danger'))) return;
          await deletePhotos(Object.values(checkin.photoIds).filter(Boolean));
          state.checkins = state.checkins.filter((c) => c.id !== checkin.id);
          await ctx.save();
          ctx.render();
        },
      }, 'Slet'),
    ),
    !hasKey ? h('p', { class: 'muted small' }, 'Analyse kræver en API-nøgle. ', h('a', { href: '#settings' }, 'Tilføj den i Indstillinger'), '.') : null,
    working ? h('p', { class: 'muted', role: 'status' }, 'Billederne vurderes. Det tager typisk under et minut.') : null,
    open && checkin.analysis ? analysisView(ctx, checkin.analysis) : null,
  );
}

async function compareCard(ctx, list) {
  const known = (id) => list.some((c) => c.id === id);
  if (!known(view.a)) view.a = list[0].id;
  if (!known(view.b)) view.b = list.at(-1).id;
  const first = list.find((c) => c.id === view.a);
  const second = list.find((c) => c.id === view.b);
  const select = (key, label) => h('label', { class: 'field grow' }, h('span', { class: 'label' }, label), h('select', {
    value: view[key], name: `compare-${key}`, onchange: (e) => { view[key] = e.target.value; ctx.render(); },
  }, list.map((c, i) => h('option', { value: c.id }, `${dateText(c.date)}${list.filter((x) => x.date === c.date).length > 1 ? ` (${i + 1})` : ''}`))));
  const urlA = await photoUrl(first.photoIds[view.pose]);
  const urlB = await photoUrl(second.photoIds[view.pose]);
  const short = { day: 'numeric', month: 'short' };
  let body;
  if (!urlA || !urlB) body = h('p', { class: 'muted' }, 'Et af de to tjek mangler et billede fra denne vinkel. Vælg en anden vinkel eller dato.');
  else if (view.side) {
    body = h('div', { class: 'side-by-side' },
      [[urlA, first, 'Før'], [urlB, second, 'Efter']].map(([url, c, label]) => h('figure', {},
        h('img', { src: url, alt: `${label}, ${dateText(c.date)}` }), h('figcaption', {}, `${label} · ${dateText(c.date, short)}`))));
  } else body = compareSlider(urlA, urlB, dateText(first.date, short), dateText(second.date, short));

  return h('section', { class: 'card' },
    h('h2', {}, 'Sammenlign'),
    h('div', { class: 'row' }, select('a', 'Før'), select('b', 'Efter')),
    h('div', { class: 'segments' }, Object.entries(POSES).map(([pose, label]) => h('label', {},
      h('input', { type: 'radio', name: 'pose', value: pose, checked: view.pose === pose, onchange: () => { view.pose = pose; ctx.render(); } }),
      h('span', {}, label)))),
    body,
    h('button', { type: 'button', class: 'btn', onclick: () => { view.side = !view.side; ctx.render(); } }, view.side ? 'Vis skyder' : 'Vis side om side'),
  );
}

export async function photos(ctx) {
  const list = byDate(ctx.state);
  const newest = list.slice().reverse();
  return h('div', {},
    h('h1', {}, 'Billeder'),
    h('section', { class: 'card' },
      h('h2', {}, 'Nyt tjek'),
      Object.keys(draft.photos).length ? null : h('div', { class: 'checklist' },
        h('strong', {}, 'Før første billede'),
        h('ul', {}, TIPS.map((tip) => h('li', {}, tip)))),
      h('div', { class: 'slots' }, Object.keys(POSES).map((pose) => slotPicker(ctx, pose))),
      h('label', { class: 'field' }, h('span', { class: 'label' }, 'Vægt i dag (valgfri)'), h('input', {
        type: 'text', inputmode: 'decimal', name: 'checkin-weight', autocomplete: 'off', value: draft.weight,
        oninput: (e) => { draft.weight = e.target.value; },
      })),
      h('button', { type: 'button', class: 'btn primary big', onclick: () => saveCheckin(ctx) }, 'Gem tjek'),
      h('p', { class: 'muted small' }, 'Billederne gemmes kun på din telefon. De sendes først afsted, hvis du trykker Analysér.'),
    ),
    list.length >= 2 ? await compareCard(ctx, list) : null,
    newest.length
      ? await Promise.all(newest.map((c) => checkinCard(ctx, c)))
      : h('p', { class: 'empty' }, 'Tag dit første tjek ovenfor. Om 3–4 uger kan du sammenligne.'),
  );
}
