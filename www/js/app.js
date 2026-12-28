// Boot, router and rendering.

import { h, toast, detachUrls } from './ui.js';
import { loadState, saveState, defaultState } from './store.js';
import { activeSession } from './context.js';
import { onboarding } from './views/onboarding.js';
import { today } from './views/today.js';
import { session, showTimer, stopTimer } from './views/session.js';
import { program } from './views/program.js';
import { photos } from './views/photos.js';
import { food } from './views/food.js';
import { goal } from './views/goal.js';
import { settings } from './views/settings.js';

export const APP_VERSION = '1.1.0';

const VIEWS = { today, session, program, photos, food, goal, settings };
const main = document.getElementById('main');

const ctx = {
  state: defaultState(),
  version: APP_VERSION,
  summary: null,
  route: () => (VIEWS[location.hash.slice(1)] ? location.hash.slice(1) : 'today'),
  save: () => saveState(ctx.state).catch(() => toast('Kunne ikke gemme. Er der plads på telefonen?')),
  render: () => render(),
  go(route) {
    if (location.hash === `#${route}`) render();
    else location.hash = route;
  },
  applyTheme() {
    const { theme } = ctx.state.settings;
    if (theme === 'auto') delete document.documentElement.dataset.theme;
    else document.documentElement.dataset.theme = theme;
  },
};

let renderCount = 0;
let shownRoute = null;

async function render() {
  const turn = ++renderCount;
  const setup = !ctx.state.profile;
  const route = setup ? 'onboarding' : ctx.route();
  if (!setup && route !== 'session') ctx.summary = null;
  const releaseOld = detachUrls();
  const scroll = window.scrollY;
  const focus = document.activeElement?.getAttribute?.('aria-label');

  let view;
  try {
    view = await (setup ? onboarding(ctx) : VIEWS[route](ctx));
  } catch (error) {
    console.error(error);
    view = h('section', { class: 'card' }, h('h2', {}, 'Noget gik galt'), h('p', {}, 'Luk appen og åbn den igen. Dine data er gemt.'));
  }
  if (turn !== renderCount) return;

  document.body.dataset.route = route;
  main.replaceChildren(view);
  releaseOld();
  for (const link of document.querySelectorAll('.tabs a')) {
    const current = link.hash === `#${route}` || (route === 'session' && link.hash === '#today');
    if (current) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
  if (route === shownRoute) {
    window.scrollTo(0, scroll);
    if (focus) main.querySelector(`[aria-label="${CSS.escape(focus)}"]`)?.focus({ preventScroll: true });
  } else {
    window.scrollTo(0, 0);
    shownRoute = route;
  }
}

async function boot() {
  try {
    ctx.state = await loadState();
  } catch (error) {
    console.error(error);
    main.replaceChildren(h('p', { class: 'empty' }, 'Appen kunne ikke åbne sit lager. Genstart appen.'));
    return;
  }
  ctx.applyTheme();
  // Ask the system not to evict the logbook under storage pressure.
  navigator.storage?.persist?.().catch(() => {});
  if (activeSession(ctx.state) && !location.hash) history.replaceState(null, '', '#session');
  window.addEventListener('hashchange', () => {
    // The Android back button must not leave a dialog hanging over another screen.
    document.querySelectorAll('dialog[open]').forEach((d) => d.close());
    render();
  });
  await render();
  if (activeSession(ctx.state)) showTimer(ctx);
  else stopTimer();
}

boot();
