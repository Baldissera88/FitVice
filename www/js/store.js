// IndexedDB wrapper: one state document plus photo blobs.

import { exerciseById, cleanPriority } from './program.js';
import { newProfile } from './fields.js';
import { parseAnalysis, DEFAULT_MODEL } from './coach.js';

const DB_NAME = 'fitvice';
export const STATE_VERSION = 1;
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
    food: { days: {} },
    settings: { apiKey: '', model: DEFAULT_MODEL, theme: 'auto', photoConsent: false },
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

/** Brings stored or imported data up to the current shape. */
export function migrate(input) {
  const base = defaultState();
  const s = { ...base, ...object(input) };
  // Later versions add `if (s.v < n)` steps here.
  s.v = STATE_VERSION;
  s.settings = { ...base.settings, ...object(s.settings) };
  s.food = { days: object(s.food?.days) };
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
