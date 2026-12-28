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
State uncertainty: photos are affected by light, angle, distance and pose. If the photos are unsuitable for an assessment, say so in "summary" and leave the lists short.
If the person appears to be a minor, do not estimate body fat (use null) and keep the advice about training habits only.
Answer in Danish with exactly one JSON object and nothing else, in this shape:
{"summary": string, "strengths": [string], "focus": [{"muscle": string, "reason": string}], "posture": [string], "bodyFatRange": {"low": number, "high": number} or null, "changeSinceLast": string or null, "actions": [string]}
"muscle" must be one of: ${MUSCLES.join(', ')}. Give at most 4 focus items and 3 to 5 concrete actions. "changeSinceLast" is null unless a previous analysis is provided.`;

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

/** images: [{pose, base64}] in the order they should be sent. */
export function buildRequest({ profile, checkin, images, previousAnalysis = null, weights = [], adherence = null, settings }) {
  const model = (settings.model || '').trim() || DEFAULT_MODEL;
  const content = [];
  for (const img of images) {
    content.push({ type: 'text', text: `Billede: ${POSES[img.pose] || img.pose}` });
    content.push({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: img.base64 } });
  }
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
  const bodyFatRange = Number.isFinite(low) && Number.isFinite(high) && low >= 3 && high <= 65 && low <= high
    ? { low, high } : null;

  return {
    summary,
    strengths: strList(data.strengths, 6),
    focus,
    posture: strList(data.posture, 6),
    bodyFatRange,
    changeSinceLast: str(data.changeSinceLast, 1000) || null,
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

/** photos: {front?: Blob, side?: Blob, back?: Blob} */
export async function analyseCheckin({ photos, ...input }) {
  if (!input.settings?.apiKey) throw new CoachError('Der mangler en API-nøgle. Tilføj den i Indstillinger.');
  const images = [];
  for (const pose of Object.keys(POSES)) {
    if (photos[pose]) images.push({ pose, base64: await blobToBase64(photos[pose]) });
  }
  if (!images.length) throw new CoachError('Tjekket har ingen billeder at analysere.');
  const reply = await send(buildRequest({ ...input, images }));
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
