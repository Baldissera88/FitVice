// Everything that only exists on a phone. Each call is guarded: the app must work
// in a plain browser and on a device where a plugin is missing or refuses.

const plugin = (name) => window.Capacitor?.Plugins?.[name] || null;

async function attempt(work) {
  try {
    return await work();
  } catch {
    return null;
  }
}

// ---------- Screen awake ----------

let wakeLock = null;
let wantAwake = false;

export async function keepAwake() {
  wantAwake = true;
  const keep = plugin('KeepAwake');
  if (keep) await attempt(() => keep.keepAwake());
  else if (!wakeLock && document.visibilityState === 'visible') {
    wakeLock = await attempt(() => navigator.wakeLock?.request('screen'));
    wakeLock?.addEventListener?.('release', () => { wakeLock = null; });
  }
}

export async function allowSleep() {
  wantAwake = false;
  const keep = plugin('KeepAwake');
  if (keep) await attempt(() => keep.allowSleep());
  const lock = wakeLock;
  wakeLock = null;
  if (lock) await attempt(() => lock.release());
}

// The browser drops a wake lock when the app is hidden.
document.addEventListener('visibilitychange', () => {
  if (wantAwake && document.visibilityState === 'visible') keepAwake();
});

// ---------- Rest end ----------

const NOTICE_ID = 1;

export const canNotify = () => !!plugin('LocalNotifications');

export async function askNotifyPermission() {
  const notes = plugin('LocalNotifications');
  if (!notes) return false;
  const result = await attempt(() => notes.requestPermissions());
  return result?.display === 'granted';
}

export function scheduleRestNotice(at) {
  const notes = plugin('LocalNotifications');
  if (!notes) return;
  attempt(async () => {
    await notes.cancel({ notifications: [{ id: NOTICE_ID }] });
    await notes.schedule({
      notifications: [{ id: NOTICE_ID, title: 'Pausen er slut', body: 'Klar til næste sæt.', schedule: { at: new Date(at), allowWhileIdle: true } }],
    });
  });
}

export function cancelRestNotice() {
  const notes = plugin('LocalNotifications');
  if (notes) attempt(() => notes.cancel({ notifications: [{ id: NOTICE_ID }] }));
}

export const vibrate = () => attempt(() => navigator.vibrate?.([200, 100, 200]));

let audio = null;

/** Call from a tap, so the sound is allowed to play later. */
export function primeSound() {
  attempt(() => {
    const Audio = window.AudioContext || window.webkitAudioContext;
    if (!Audio) return null;
    audio ??= new Audio();
    return audio.resume();
  });
}

export function beep() {
  attempt(() => {
    primeSound();
    if (!audio) return;
    for (const delay of [0, 0.22]) {
      const tone = audio.createOscillator();
      const gain = audio.createGain();
      const from = audio.currentTime + delay;
      tone.frequency.value = 880;
      gain.gain.setValueAtTime(0.25, from);
      gain.gain.exponentialRampToValueAtTime(0.001, from + 0.18);
      tone.connect(gain).connect(audio.destination);
      tone.start(from);
      tone.stop(from + 0.18);
    }
  });
}

// ---------- Android Back ----------

/** Back closes a dialog, then walks back through the screens, then minimises. */
export function listenForBack(currentRoute) {
  const app = plugin('App');
  if (!app) return;
  attempt(() => app.addListener('backButton', () => {
    const open = [...document.querySelectorAll('dialog[open]')];
    if (open.length) open.at(-1).close();
    else if (currentRoute() === 'today') attempt(() => app.minimizeApp());
    else if (history.length > 1) history.back();
    else location.hash = 'today';
  }));
}
