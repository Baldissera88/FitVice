// Settings: profile, API key, theme, backup and deletion.

import { h, num, parseNum, toast, dialog, confirmDialog, dateText } from '../ui.js';
import { fields, validate } from '../fields.js';
import { testKey, DEFAULT_MODEL, CoachError } from '../coach.js';
import { exportBackup, exportCsv, readBackup, applyBackup } from '../backup.js';
import { canNotify, askNotifyPermission, primeSound } from '../native.js';
import { DEFAULT_GEAR } from '../program.js';
import { clearAll, defaultState } from '../store.js';
import { rebuild, logChange } from './program.js';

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
      logChange(ctx.state, 'Programmet blev bygget om efter ændringer i profilen.');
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

function sessionCard(ctx) {
  const { settings } = ctx.state;
  const save = () => ctx.save();
  const field = (label, name, value, apply, hint) => h('label', { class: 'field' }, h('span', { class: 'label' }, label), h('input', {
    type: 'text', inputmode: 'decimal', name, autocomplete: 'off', value,
    onchange: async (e) => {
      if (!apply(e.target.value)) { toast('Tallet kan ikke bruges.'); ctx.render(); return; }
      await save();
      toast('Gemt.');
    },
  }), hint ? h('span', { class: 'hint' }, hint) : null);
  const within = (text, min, max) => {
    const n = parseNum(text);
    return n >= min && n <= max ? n : null;
  };
  const toggle = (label, hint, name, checked, onchange) => h('label', { class: 'choice' },
    h('input', { type: 'checkbox', name, checked, onchange }), h('span', {}, h('strong', {}, label), hint ? h('small', {}, hint) : null));
  return h('section', { class: 'card' },
    h('h2', {}, 'Træning'),
    field('Stangens vægt i kg', 'barKg', num(settings.barKg, 2), (text) => {
      const n = within(text, 1, 40);
      if (n) settings.barKg = n;
      return !!n;
    }),
    field('Dine skiver i kg', 'plates', settings.plates.map((p) => num(p, 2)).join('; '), (text) => {
      // Semicolons or spaces separate the plates, so decimal commas work.
      const list = text.split(/[;\s]+/).map((x) => x.replace(/,$/, '')).filter(Boolean).map((x) => within(x, 0.25, 50));
      if (list.length && list.every(Boolean)) settings.plates = [...new Set(list)].sort((a, b) => b - a);
      else if (!text.trim()) settings.plates = [...DEFAULT_GEAR.plates];
      else return false;
      return true;
    }, 'Adskil med semikolon, fx 20; 10; 5; 2,5; 1,25'),
    field('Spring mellem håndvægte i kg', 'dumbbellStep', num(settings.dumbbellStep, 2), (text) => {
      const n = within(text, 0.5, 10);
      if (n) settings.dumbbellStep = n;
      return !!n;
    }),
    h('div', { class: 'choices' },
      toggle('Lyd når pausen er slut', null, 'sound', settings.sound, (e) => {
        settings.sound = e.target.checked;
        if (settings.sound) primeSound();
        save();
      }),
      toggle('Besked når pausen er slut', canNotify() ? 'Virker også med slukket skærm' : 'Virker kun i appen på telefonen', 'restNotify', settings.restNotify, async (e) => {
        const box = e.target;
        if (box.checked && !(await askNotifyPermission())) {
          box.checked = false;
          toast('Telefonen gav ikke lov til beskeder.');
        }
        settings.restNotify = box.checked;
        save();
      }),
    ),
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
    h('p', { class: 'small last-backup' }, `Sidste backup: ${ctx.state.settings.lastBackupAt ? dateText(ctx.state.settings.lastBackupAt) : 'aldrig'}`),
    h('div', { class: 'stack' },
      h('button', {
        type: 'button', class: 'btn',
        onclick: async () => {
          try {
            await exportBackup(ctx.state);
            ctx.state.settings.lastBackupAt = new Date().toISOString();
            await ctx.save();
            toast('Backup lavet.');
            ctx.render();
          } catch {
            toast('Backup blev ikke gemt');
          }
        },
      }, 'Eksportér backup'),
      h('label', { class: 'btn file' }, 'Importér backup', file),
      h('button', {
        type: 'button', class: 'btn',
        onclick: async () => {
          try {
            await exportCsv(ctx.state);
            toast('CSV-fil lavet.');
          } catch {
            toast('CSV-filen blev ikke gemt');
          }
        },
      }, 'Eksportér pas som CSV'),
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
    sessionCard(ctx),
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
