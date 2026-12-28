// Settings: profile, API key, theme, backup and deletion.

import { h, toast, dialog, confirmDialog, dateText } from '../ui.js';
import { fields, validate } from '../fields.js';
import { testKey, DEFAULT_MODEL, CoachError } from '../coach.js';
import { exportBackup, readBackup, applyBackup } from '../backup.js';
import { clearAll, defaultState } from '../store.js';
import { rebuild } from './program.js';

const REBUILD_KEYS = ['daysPerWeek', 'goal', 'equipment', 'homeItems', 'experience', 'minutes'];

function profileCard(ctx) {
  // Edit a copy, so invalid values never reach the state.
  const p = structuredClone(ctx.state.profile);
  const home = h('div', {}, fields.homeItems(p));
  home.hidden = !p.equipment.homeGear;

  async function save(e) {
    e.preventDefault();
    const error = validate(p, ['name', 'birthYear', 'heightCm', 'places', 'homeItems', 'targetWeightKg']);
    if (error) { toast(error); return; }
    const changed = REBUILD_KEYS.some((k) => JSON.stringify(p[k]) !== JSON.stringify(ctx.state.profile[k]));
    ctx.state.profile = p;
    await ctx.save();
    if (changed && await confirmDialog('Byg programmet om?', 'Du har ændret noget, der påvirker programmet. Dine vægte og din historik bevares.', 'Byg programmet om')) {
      await rebuild(ctx);
      toast('Profil gemt, og programmet er bygget om.');
    } else toast('Profil gemt.');
    ctx.render();
  }

  return h('form', { class: 'card', novalidate: true, onsubmit: save, id: 'profile-form' },
    h('h2', {}, 'Profil'),
    fields.name(p), fields.sex(p), fields.birthYear(p), fields.height(p), fields.target(p), fields.goal(p),
    fields.experience(p), fields.days(p), fields.minutes(p),
    fields.places(p, () => { home.hidden = !p.equipment.homeGear; }), home,
    h('button', { type: 'submit', class: 'btn primary' }, 'Gem profil'),
  );
}

function keyCard(ctx) {
  const { settings } = ctx.state;
  const key = h('input', {
    type: 'password', name: 'apiKey', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', value: settings.apiKey,
    placeholder: 'sk-ant-…', onchange: () => { settings.apiKey = key.value.trim(); ctx.save(); },
  });
  const show = h('button', {
    type: 'button', class: 'btn', 'aria-pressed': 'false',
    onclick: () => {
      const hidden = key.type === 'password';
      key.type = hidden ? 'text' : 'password';
      show.textContent = hidden ? 'Skjul' : 'Vis';
      show.setAttribute('aria-pressed', String(hidden));
    },
  }, 'Vis');
  const test = h('button', {
    type: 'button', class: 'btn',
    onclick: async () => {
      settings.apiKey = key.value.trim();
      await ctx.save();
      test.disabled = true;
      test.textContent = 'Tester…';
      try {
        await testKey(settings);
        toast('Nøglen virker.');
      } catch (error) {
        toast(error instanceof CoachError ? error.message : 'Testen mislykkedes.');
      }
      test.disabled = false;
      test.textContent = 'Test nøgle';
    },
  }, 'Test nøgle');
  return h('section', { class: 'card' },
    h('h2', {}, 'Billedanalyse'),
    h('p', { class: 'muted small' }, 'Analysen bruger din egen API-nøgle fra Anthropic Console og betales efter forbrug. Nøglen gemmes kun på denne enhed og kommer ikke med i backup.'),
    h('label', { class: 'field' }, h('span', { class: 'label' }, 'API-nøgle'), key),
    h('div', { class: 'row wrap' }, show, test, h('button', {
      type: 'button', class: 'btn quiet danger-text',
      onclick: async () => { settings.apiKey = ''; key.value = ''; await ctx.save(); toast('Nøglen er slettet.'); },
    }, 'Slet nøgle')),
    h('label', { class: 'field' }, h('span', { class: 'label' }, 'Model'), h('input', {
      type: 'text', name: 'model', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', value: settings.model,
      onchange: (e) => { settings.model = e.target.value.trim() || DEFAULT_MODEL; e.target.value = settings.model; ctx.save(); },
    })),
  );
}

function dataCard(ctx) {
  const file = h('input', {
    type: 'file', accept: 'application/json,.json', name: 'import', 'aria-label': 'Importér backup',
    onchange: async () => {
      const chosen = file.files?.[0];
      file.value = '';
      if (!chosen) return;
      try {
        const backup = readBackup(await chosen.text());
        const when = backup.exportedAt ? ` fra ${dateText(backup.exportedAt)}` : '';
        if (!(await confirmDialog('Erstat alle data?', `Backuppen${when} erstatter alt, der ligger i appen nu.`, 'Erstat', 'danger'))) return;
        ctx.state = await applyBackup(backup);
        ctx.applyTheme();
        toast('Backuppen er indlæst.');
        ctx.go('today');
      } catch (error) {
        await dialog({ title: 'Import mislykkedes', text: error.message });
      }
    },
  });
  return h('section', { class: 'card' },
    h('h2', {}, 'Data'),
    h('p', { class: 'muted small' }, 'Alt ligger på denne enhed. Tag en backup jævnligt. Filen indeholder dine billeder, så pas på den.'),
    h('div', { class: 'stack' },
      h('button', {
        type: 'button', class: 'btn',
        onclick: async () => {
          try {
            await exportBackup(ctx.state);
            toast('Backup lavet.');
          } catch {
            toast('Backup mislykkedes.');
          }
        },
      }, 'Eksportér backup'),
      h('label', { class: 'btn file' }, 'Importér backup', file),
      h('button', { type: 'button', class: 'btn danger', onclick: () => deleteAll(ctx) }, 'Slet alle data'),
    ),
  );
}

async function deleteAll(ctx) {
  let typed = '';
  const ok = await dialog({
    title: 'Slet alle data?',
    text: 'Profil, program, historik, billeder og API-nøgle slettes. Det kan ikke fortrydes.',
    body: (close) => h('form', { onsubmit: (e) => { e.preventDefault(); if (typed === 'SLET') close(true); } },
      h('label', { class: 'field' }, h('span', { class: 'label' }, 'Skriv SLET for at bekræfte'), h('input', {
        type: 'text', name: 'confirm', autocomplete: 'off', autocapitalize: 'characters',
        oninput: (e) => {
          typed = e.target.value.trim();
          e.target.closest('dialog').querySelector('.btn.danger').disabled = typed !== 'SLET';
        },
      }))),
    onOpen: (node) => { node.querySelector('.btn.danger').disabled = true; },
    actions: [{ label: 'Slet alt', value: 'try', kind: 'danger' }, { label: 'Annuller', value: false }],
  });
  if (ok !== true && !(ok === 'try' && typed === 'SLET')) return;
  await clearAll();
  ctx.state = defaultState();
  ctx.applyTheme();
  ctx.go('today');
  toast('Alle data er slettet.');
}

export function settings(ctx) {
  const { state } = ctx;
  return h('div', {},
    h('h1', {}, 'Indstillinger'),
    profileCard(ctx),
    keyCard(ctx),
    h('section', { class: 'card' },
      h('h2', {}, 'Udseende'),
      h('div', { class: 'segments' }, [['auto', 'Følg telefonen'], ['light', 'Lys'], ['dark', 'Mørk']].map(([value, label]) => h('label', {},
        h('input', {
          type: 'radio', name: 'theme', value, checked: state.settings.theme === value,
          onchange: async () => { state.settings.theme = value; ctx.applyTheme(); await ctx.save(); },
        }),
        h('span', {}, label)))),
    ),
    dataCard(ctx),
    h('footer', { class: 'muted small' },
      h('p', {}, `FitVice ${ctx.version}`),
      h('p', {}, '© 2026 Daniel L. Baldissera. Alle rettigheder forbeholdes.'),
    ),
  );
}
