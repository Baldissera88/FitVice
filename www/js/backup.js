// Export and import of all data as one JSON file.

import { loadState, allPhotos, replaceAll, migrate, STATE_VERSION } from './store.js';
import { blobToBase64 } from './coach.js';
import { isoDate } from './nutrition.js';

export async function buildBackup(state) {
  const photos = [];
  for (const p of await allPhotos()) {
    photos.push({ id: p.id, checkinId: p.checkinId, pose: p.pose, takenAt: p.takenAt, data: await blobToBase64(p.blob) });
  }
  const { apiKey, ...settings } = state.settings;
  return { app: 'fitvice', v: state.v, exportedAt: new Date().toISOString(), state: { ...state, settings }, photos };
}

export async function exportBackup(state) {
  const name = `fitvice-backup-${isoDate()}.json`;
  const data = JSON.stringify(await buildBackup(state));
  const cap = window.Capacitor;
  if (cap?.isNativePlatform?.()) {
    const { Filesystem, Share } = cap.Plugins;
    const result = await Filesystem.writeFile({ path: name, data, directory: 'CACHE', encoding: 'utf8' });
    try {
      await Share.share({ title: name, url: result.uri });
    } catch (error) {
      if (!/cancel/i.test(error?.message || '')) throw error;
    }
    return name;
  }
  const url = URL.createObjectURL(new Blob([data], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  return name;
}

const jpegBlob = (base64) => {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return new Blob([bytes], { type: 'image/jpeg' });
};

/** Validates a backup file. Throws an Error with a Danish message. */
export function readBackup(text) {
  let file;
  try {
    file = JSON.parse(text);
  } catch {
    throw new Error('Filen er ikke en gyldig backup.');
  }
  if (file?.app !== 'fitvice' || !file.state || !Number.isInteger(file.v)) throw new Error('Filen er ikke en FitVice-backup.');
  if (file.v > STATE_VERSION) throw new Error('Backuppen er lavet med en nyere version af FitVice. Opdatér appen først.');
  let photos;
  try {
    photos = (file.photos || []).map(({ id, checkinId, pose, takenAt, data }) => {
      if (!id || typeof data !== 'string') throw new Error('photo');
      return { id, checkinId, pose, takenAt, blob: jpegBlob(data) };
    });
  } catch {
    throw new Error('Et billede i backuppen er beskadiget.');
  }
  return { state: migrate(file.state), photos, exportedAt: file.exportedAt };
}

/** Replaces all data, keeping the API key already on this device. */
export async function applyBackup({ state, photos }) {
  const current = await loadState();
  state.settings.apiKey = current.settings.apiKey;
  state.settings.photoConsent = current.settings.photoConsent;
  await replaceAll(state, photos);
  return state;
}
