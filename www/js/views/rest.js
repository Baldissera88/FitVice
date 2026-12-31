// The rest timer: a bar above the tabs (or above the session dock).

import { h, toast } from '../ui.js';
import { activeSession } from '../context.js';
import { vibrate, beep, scheduleRestNotice, cancelRestNotice } from '../native.js';

let handle = null;

export function stopTimer() {
  clearInterval(handle);
  handle = null;
  document.getElementById('rest').hidden = true;
}

/** Ends the rest early and withdraws the notification. */
export function clearRest(ctx, session) {
  session.restUntil = null;
  cancelRestNotice();
  ctx.save();
  stopTimer();
}

export function startRest(ctx, session, seconds) {
  session.restUntil = Date.now() + seconds * 1000;
  if (ctx.state.settings.restNotify) scheduleRestNotice(session.restUntil);
}

export function showTimer(ctx) {
  stopTimer();
  const session = activeSession(ctx.state);
  if (!session?.restUntil || session.restUntil <= Date.now()) return;
  const box = document.getElementById('rest');
  const time = h('strong', { class: 'numbers' });
  const shift = (seconds) => {
    session.restUntil += seconds * 1000;
    if (ctx.state.settings.restNotify) scheduleRestNotice(session.restUntil);
    ctx.save();
    tick();
  };
  box.replaceChildren(
    h('span', {}, 'Pause'), time,
    h('button', { type: 'button', class: 'btn small', onclick: () => shift(30) }, '+30 s'),
    h('button', { type: 'button', class: 'btn small', onclick: () => clearRest(ctx, session) }, 'Spring over'),
  );
  function tick() {
    const left = Math.ceil((session.restUntil - Date.now()) / 1000);
    // With the app on screen the bar, sound and buzz are enough.
    if (left <= 1 && document.visibilityState === 'visible') cancelRestNotice();
    if (left <= 0) {
      vibrate();
      if (ctx.state.settings.sound) beep();
      session.restUntil = null;
      ctx.save();
      stopTimer();
      toast('Pausen er slut. Næste sæt!');
      return;
    }
    time.textContent = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
  }
  box.hidden = false;
  tick();
  handle = setInterval(tick, 250);
}
