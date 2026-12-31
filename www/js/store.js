// IndexedDB wrapper: one state document plus photo blobs.

import { exerciseById, cleanPriority, assignKeys, emptyCustom, rebuildExState, DEFAULT_GEAR } from './program.js';
import { newProfile } from './fields.js';
import { parseAnalysis, DEFAULT_MODEL } from './coach.js';

const DB_NAME = 'fitvice';
export const STATE_VERSION = 2;
let dbPromise = null;

function open() {
  dbPromise ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore('kv');
      req.result.createObjectStore('photos', { keyPath: 'id' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

/** Runs `work(stores)` in one transaction and resolves with its request result. */
async function tx(names, mode, work) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const t = db.transaction(names, mode);
    const request = work((name) => t.objectStore(name));
    t.oncomplete = () => resolve(request?.result);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error);
  });
}

export function defaultState() {
  return {
    v: STATE_VERSION,
    profile: null,
    weights: [],
    program: null,
    sessions: [],
    exState: {},
    checkins: [],
    food: { days: {}, meals: [] },
    measures: [],
    custom: emptyCustom(),
    exPrefs: {},
    changeLog: [],
    settings: {
      apiKey: '', model: DEFAULT_MODEL, theme: 'auto', photoConsent: false,
      barKg: DEFAULT_GEAR.barKg, plates: [...DEFAULT_GEAR.plates], dumbbellStep: DEFAULT_GEAR.dumbbellStep,
      sound: true, restNotify: false, lastBackupAt: null,
    },
  };
}

const list = (v) => (Array.isArray(v) ? v : []);
const object = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});

function cleanAnalysis(a) {
  if (!a) return null;
  try {
    return parseAnalysis(JSON.stringify(a));
  } catch {
    return null;
  }
}

/**
 * Version 2: program items get identity keys, per-item swaps move to the custom
 * edits, and progression entries learn when they were last trained. Nothing is
 * recomputed, so the suggested weights stay what they were.
 */
function toVersion2(s) {
  if (s.program) {
    assignKeys(s.program);
    for (const day of s.program.days) {
      for (const item of day.items) if (item.swaps) s.custom.swaps[item.key] = { ...item.swaps };
    }
  }
  const replayed = rebuildExState(s.sessions, { experience: s.profile?.experience });
  for (const [exId, entry] of Object.entries(s.exState)) {
    const seen = replayed[exId];
    s.exState[exId] = { ...entry, last: entry.last || seen?.last, lastKg: entry.lastKg ?? seen?.lastKg ?? entry.kg };
  }
}

/** Brings stored or imported data up to the current shape. */
export function migrate(input) {
  const base = defaultState();
  const s = { ...base, ...object(input) };
  const version = Number.isInteger(input?.v) ? input.v : STATE_VERSION;
  s.v = STATE_VERSION;
  s.settings = { ...base.settings, ...object(s.settings) };
  s.food = { days: object(s.food?.days), meals: list(s.food?.meals).filter((m) => m?.id && m.name && m.proteinG >= 0 && m.kcal >= 0) };
  s.measures = list(s.measures).filter((m) => typeof m?.date === 'string' && m.waistCm > 0);
  s.exPrefs = object(s.exPrefs);
  s.changeLog = list(s.changeLog).filter((c) => typeof c?.date === 'string' && typeof c.text === 'string').slice(-40);
  const custom = object(s.custom);
  s.custom = {
    swaps: object(custom.swaps), removed: list(custom.removed), sets: object(custom.sets),
    added: Object.fromEntries(Object.entries(object(custom.added))
      .map(([day, items]) => [day, list(items).filter((i) => i?.key && i.slot && exerciseById(i.exId))])),
    order: object(custom.order),
  };
  s.exState = object(s.exState);
  s.weights = list(s.weights).filter((w) => typeof w?.date === 'string' && Number.isFinite(w.kg));
  s.checkins = list(s.checkins)
    .filter((c) => c?.id && typeof c.date === 'string')
    .map((c) => ({ ...c, photoIds: object(c.photoIds), analysis: cleanAnalysis(c.analysis) }));
  s.sessions = list(s.sessions)
    .filter((x) => x?.id && typeof x.startedAt === 'string')
    .map((x) => ({
      ...x,
      sets: list(x.sets).filter((set) => exerciseById(set?.exId)),
      plan: list(x.plan).filter((p) => p?.slot && exerciseById(p.exId)),
    }))
    // An unfinished session without a plan cannot be resumed.
    .filter((x) => x.finishedAt || x.plan.length || x.run);
  const days = s.program?.days;
  const usable = Array.isArray(days) && days.length
    && days.every((d) => list(d.items).every((i) => i?.slot && exerciseById(i.exId)));
  if (!usable) s.program = null;
  if (s.program) s.program = { ...s.program, priority: cleanPriority(object(s.program.priority)), nextIndex: Number(s.program.nextIndex) || 0 };
  if (version < 2) toVersion2(s);
  if (s.profile) {
    const fallback = newProfile();
    const p = object(s.profile);
    s.profile = { ...fallback, ...p, equipment: { ...fallback.equipment, ...object(p.equipment) }, homeItems: { ...fallback.homeItems, ...object(p.homeItems) } };
  }
  return s;
}

export async function loadState() {
  const stored = await tx(['kv'], 'readonly', (s) => s('kv').get('state'));
  return stored ? migrate(stored) : defaultState();
}

export const saveState = (state) => tx(['kv'], 'readwrite', (s) => { s('kv').put(state, 'state'); });

export const putPhotos = (records) => tx(['photos'], 'readwrite', (s) => { records.forEach((r) => s('photos').put(r)); });
export const getPhoto = (id) => tx(['photos'], 'readonly', (s) => s('photos').get(id));
export const allPhotos = () => tx(['photos'], 'readonly', (s) => s('photos').getAll());
export const deletePhotos = (ids) => tx(['photos'], 'readwrite', (s) => { ids.forEach((id) => s('photos').delete(id)); });

/** Replaces everything in one transaction, so a failed import changes nothing. */
export const replaceAll = (state, photos) => tx(['kv', 'photos'], 'readwrite', (s) => {
  s('kv').clear();
  s('photos').clear();
  s('kv').put(state, 'state');
  photos.forEach((p) => s('photos').put(p));
});

export const clearAll = () => tx(['kv', 'photos'], 'readwrite', (s) => {
  s('kv').clear();
  s('photos').clear();
});
