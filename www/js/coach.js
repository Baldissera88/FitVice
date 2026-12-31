// Photo analysis: request building, response parsing and error messages.

import { MUSCLES, MUSCLE_NAMES, PLACES } from './program.js';
import { sortedWeights, addDays, isoDate } from './nutrition.js';

export const DEFAULT_MODEL = 'claude-sonnet-5-6';
const API_URL = 'https://api.anthropic.com/v1/messages';
export const POSES = { front: 'Forfra', side: 'Fra siden', back: 'Bagfra' };
const GOALS = { recomp: 'tabe fedt og bygge muskler (recomposition)', fatloss: 'fedttab', muscle: 'muskelopbygning', health: 'sundhed og form' };
const EXPERIENCE = { new: 'ny (under 6 måneder)', some: 'lidt øvet', trained: 'øvet (flere år)' };

export class CoachError extends Error {}

const SYSTEM = `You are a supportive, factual strength and conditioning coach looking at progress photos.
Use neutral, respectful language about the body. Never diagnose medical conditions, never suggest extreme diets or training, and never comment on attractiveness.
Never advise eating less and never give calorie figures; the app works out energy itself.
State uncertainty: photos are affected by light, angle, distance and pose. If the photos are unsuitable for an assessment, say so in "summary" and leave the lists short.
If the person appears to be a minor, do not estimate body fat (use null) and keep the advice about training habits only.
Answer in Danish with exactly one JSON object and nothing else, in this shape:
{"summary": string, "strengths": [string], "focus": [{"muscle": string, "reason": string}], "posture": [string], "bodyFatRange": {"low": number, "high": number} or null, "changeSinceLast": string or null, "changes": [{"area": string, "verdict": "clearly-better" | "slightly-better" | "no-visible-change" | "cannot-tell", "note": string}], "photoQuality": {"ok": boolean, "issues": [string]}, "confidence": "low" | "medium" | "high", "actions": [string]}
"muscle" must be one of: ${MUSCLES.join(', ')}. Give at most 4 focus items and 3 to 5 concrete actions. "changeSinceLast" is null unless a previous analysis or earlier photos are provided.
"changes" compares the earlier photos (labelled "Tidligere") with the current ones (labelled "Nu") region by region. Leave it empty when there are no earlier photos. Use "cannot-tell" whenever light, angle, distance, pose or clothing differ enough to explain the difference.
"photoQuality.ok" is false when the photos are too dark, blurred, cropped, loosely clothed or inconsistent for a fair assessment; list the problems in "issues".
"confidence" says how much weight the focus items deserve.
"bodyFatRange" is a rough visual estimate at least 5 percentage points wide.`;

function headers(apiKey) {
  return {
    'x-api-key': apiKey,
    'anthropic-version': '2023-06-01',
    'anthropic-dangerous-direct-browser-access': 'true',
    'content-type': 'application/json',
  };
}

// Current models think before answering; low effort keeps that short and cheap.
const effortFor = (model) => (/^claude-(sonnet|opus|fable)-/.test(model) ? { output_config: { effort: 'low' } } : {});

function profileText({ profile, checkin, previousAnalysis, weights, adherence }) {
  const year = Number((checkin?.date || isoDate()).slice(0, 4));
  const places = Object.keys(PLACES).filter((p) => profile.equipment?.[p]).map((p) => PLACES[p]);
  const since = addDays(checkin?.date || isoDate(), -56);
  const recent = sortedWeights(weights).filter((w) => w.date >= since).map((w) => `${w.date}: ${w.kg} kg`);
  const lines = [
    `Dato for billederne: ${checkin?.date || isoDate()}`,
    `Køn: ${profile.sex === 'f' ? 'kvinde' : 'mand'}`,
    `Alder: ca. ${year - profile.birthYear} år`,
    `Højde: ${profile.heightCm} cm`,
    checkin?.weightKg ? `Vægt ved tjek: ${checkin.weightKg} kg` : null,
    profile.targetWeightKg ? `Målvægt: ${profile.targetWeightKg} kg` : null,
    `Mål: ${GOALS[profile.goal] || profile.goal}`,
    `Erfaring: ${EXPERIENCE[profile.experience] || profile.experience}`,
    `Planlagt: ${profile.daysPerWeek} træningsdage om ugen à ${profile.minutes} minutter`,
    `Træningssteder: ${places.join(', ') || 'ikke angivet'}`,
    adherence != null ? `Faktisk gennemført: ${adherence.toFixed(1)} pas om ugen de seneste 4 uger` : null,
    recent.length ? `Vægt de seneste 8 uger: ${recent.join('; ')}` : 'Ingen vægtmålinger de seneste 8 uger',
  ];
  if (previousAnalysis) {
    const focus = (previousAnalysis.focus || []).map((f) => MUSCLE_NAMES[f.muscle]).join(', ');
    lines.push(`Forrige analyse: ${previousAnalysis.summary} Fokusområder: ${focus || 'ingen'}.`);
  }
  return lines.filter(Boolean).join('\n');
}

/**
 * images: [{pose, base64}] in the order they should be sent. `previous` is
 * {date, images} from an earlier check-in, limited to poses that are also sent now.
 */
export function buildRequest({ profile, checkin, images, previous = null, previousAnalysis = null, weights = [], adherence = null, settings }) {
  const model = (settings.model || '').trim() || DEFAULT_MODEL;
  const content = [];
  const earlier = (previous?.images || []).filter((p) => images.some((i) => i.pose === p.pose));
  const add = (label, img) => {
    content.push({ type: 'text', text: label });
    content.push({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: img.base64 } });
  };
  for (const img of earlier) add(`Tidligere (${previous.date}): ${POSES[img.pose] || img.pose}`, img);
  for (const img of images) add(earlier.length ? `Nu (${checkin?.date || isoDate()}): ${POSES[img.pose] || img.pose}` : `Billede: ${POSES[img.pose] || img.pose}`, img);
  content.push({ type: 'text', text: profileText({ profile, checkin, previousAnalysis, weights, adherence }) });
  return {
    url: API_URL,
    headers: headers(settings.apiKey),
    body: {
      model,
      // Thinking counts against this limit, so it is well above the answer size.
      max_tokens: 8000,
      ...effortFor(model),
      system: SYSTEM,
      messages: [{ role: 'user', content }],
    },
  };
}

const str = (v, max = 600) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const strList = (v, max) => (Array.isArray(v) ? v.map((x) => str(x)).filter(Boolean).slice(0, max) : []);

export const CHANGE_VERDICTS = {
  'clearly-better': 'Tydeligt bedre',
  'slightly-better': 'Lidt bedre',
  'no-visible-change': 'Ingen synlig forskel',
  'cannot-tell': 'Kan ikke afgøres',
};
export const CONFIDENCE = { low: 'Lav', medium: 'Middel', high: 'Høj' };

/** Whether an analysis is sound enough to change the program on its own. */
export const canApply = (a) => a.confidence !== 'low' && a.photoQuality?.ok !== false;

export function parseAnalysis(text) {
  const fail = () => new CoachError('Svaret fra analysen kunne ikke læses. Prøv igen.');
  const raw = String(text || '').replace(/```(?:json)?/gi, '');
  const from = raw.indexOf('{');
  const to = raw.lastIndexOf('}');
  if (from < 0 || to <= from) throw fail();
  let data;
  try {
    data = JSON.parse(raw.slice(from, to + 1));
  } catch {
    throw fail();
  }
  const summary = str(data?.summary, 1500);
  if (!summary) throw fail();

  const seen = new Set();
  const focus = [];
  for (const f of Array.isArray(data.focus) ? data.focus : []) {
    if (!f || !MUSCLES.includes(f.muscle) || seen.has(f.muscle)) continue;
    seen.add(f.muscle);
    focus.push({ muscle: f.muscle, reason: str(f.reason) });
    if (focus.length === 4) break;
  }

  const low = data.bodyFatRange?.low;
  const high = data.bodyFatRange?.high;
  let bodyFatRange = Number.isFinite(low) && Number.isFinite(high) && low >= 3 && high <= 65 && low <= high
    ? { low, high } : null;
  // A photo cannot pin body fat down, so a narrow range is widened.
  if (bodyFatRange && high - low < 5) {
    const from = Math.max(3, Math.round((low + high) / 2 - 2.5));
    bodyFatRange = { low: from, high: from + 5 };
  }
  const changes = (Array.isArray(data.changes) ? data.changes : [])
    .map((c) => ({ area: str(c?.area, 80), verdict: CHANGE_VERDICTS[c?.verdict] ? c.verdict : 'cannot-tell', note: str(c?.note) }))
    .filter((c) => c.area).slice(0, 8);
  const quality = data.photoQuality;

  return {
    summary,
    strengths: strList(data.strengths, 6),
    focus,
    posture: strList(data.posture, 6),
    bodyFatRange,
    changeSinceLast: str(data.changeSinceLast, 1000) || null,
    changes,
    photoQuality: { ok: quality?.ok !== false, issues: strList(quality?.issues, 5) },
    confidence: ['low', 'medium', 'high'].includes(data.confidence) ? data.confidence : 'medium',
    actions: strList(data.actions, 5),
  };
}

export function errorMessage(status) {
  if (status === 401) return 'API-nøglen blev afvist. Tjek den i Indstillinger.';
  if (status === 403) return 'API-nøglen har ikke adgang til det her. Tjek den i Anthropic Console.';
  if (status === 404) return 'Modellen blev ikke fundet. Tjek modelnavnet i Indstillinger.';
  if (status === 413) return 'Billederne er for store til analyse.';
  if (status === 429) return 'Der er for mange forespørgsler lige nu. Prøv igen senere.';
  if (status === 529 || status >= 500) return 'Tjenesten er optaget lige nu. Prøv igen senere.';
  return 'Forespørgslen blev afvist. Tjek at der er kredit på kontoen, og at modelnavnet er rigtigt.';
}

async function send({ url, headers: head, body }) {
  let res;
  try {
    res = await fetch(url, { method: 'POST', headers: head, body: JSON.stringify(body), signal: AbortSignal.timeout(120000) });
  } catch {
    throw new CoachError('Ingen forbindelse. Tjek internettet, og prøv igen.');
  }
  if (!res.ok) throw new CoachError(errorMessage(res.status));
  try {
    return await res.json();
  } catch {
    throw new CoachError('Svaret fra analysen kunne ikke læses. Prøv igen.');
  }
}

export function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1] || '');
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

const toImages = async (photos) => {
  const images = [];
  for (const pose of Object.keys(POSES)) {
    if (photos?.[pose]) images.push({ pose, base64: await blobToBase64(photos[pose]) });
  }
  return images;
};

/** photos: {front?: Blob, side?: Blob, back?: Blob}; previous: {date, photos} */
export async function analyseCheckin({ photos, previous = null, ...input }) {
  if (!input.settings?.apiKey) throw new CoachError('Der mangler en API-nøgle. Tilføj den i Indstillinger.');
  const images = await toImages(photos);
  if (!images.length) throw new CoachError('Tjekket har ingen billeder at analysere.');
  const earlier = previous ? { date: previous.date, images: await toImages(previous.photos) } : null;
  const reply = await send(buildRequest({ ...input, images, previous: earlier }));
  if (reply.stop_reason === 'refusal') throw new CoachError('Analysen blev afvist for disse billeder. Prøv med andre billeder.');
  const text = (reply.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('\n');
  return parseAnalysis(text);
}

export async function testKey(settings) {
  if (!settings?.apiKey) throw new CoachError('Indtast en API-nøgle først.');
  const model = (settings.model || '').trim() || DEFAULT_MODEL;
  await send({
    url: API_URL,
    headers: headers(settings.apiKey),
    body: { model, max_tokens: 1024, ...effortFor(model), messages: [{ role: 'user', content: 'Svar kun: ok' }] },
  });
}
