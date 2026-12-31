// The user's own changes to the program. Each one edits the program on screen and
// records the choice in `custom`, so a rebuild applies it again. Pure.

import { buildProgram, customItem, exerciseById } from './program.js';

export const MAX_ITEM_SETS = 8;

export function swapItem(program, custom, day, item, exId, place) {
  custom.swaps[item.key] = { ...custom.swaps[item.key], [place]: exId };
  item.swaps = { ...item.swaps, [place]: exId };
  item.exId = exId;
  if (item.added) {
    const saved = custom.added[day.tpl]?.find((a) => a.key === item.key);
    if (saved) saved.exId = exId;
  }
}

export function changeSets(custom, item, delta) {
  item.sets = Math.min(MAX_ITEM_SETS, Math.max(1, item.sets + delta));
  custom.sets[item.key] = item.sets;
}

export function removeItem(custom, day, item) {
  day.items = day.items.filter((i) => i !== item);
  delete custom.sets[item.key];
  if (item.added) custom.added[day.tpl] = (custom.added[day.tpl] || []).filter((a) => a.key !== item.key);
  else if (!custom.removed.includes(item.key)) custom.removed.push(item.key);
}

export function addItem(custom, day, exId, goal, id) {
  const ex = exerciseById(exId);
  const item = customItem(ex, goal, `add-${id}`);
  custom.added[day.tpl] = [...(custom.added[day.tpl] || []), { ...item, slot: { ...item.slot } }];
  day.items.push({ ...item, added: true });
}

export function moveItem(custom, day, item, direction) {
  const from = day.items.indexOf(item);
  const to = from + direction;
  if (to < 0 || to >= day.items.length) return;
  [day.items[from], day.items[to]] = [day.items[to], day.items[from]];
  custom.order[day.tpl] = day.items.map((i) => i.key);
}

/** Forgets the edits of one day and restores what the builder makes of it. */
export function resetDay(profile, program, custom, index) {
  const day = program.days[index];
  const generated = buildProgram(profile, program.priority).days[index];
  const keys = new Set([...day.items, ...(generated?.items || []), ...(custom.added[day.tpl] || [])].map((i) => i.key));
  // Removed items are not on screen; the untouched build shows which keys belong here.
  for (const key of keys) {
    delete custom.swaps[key];
    delete custom.sets[key];
  }
  custom.removed = custom.removed.filter((key) => !keys.has(key));
  delete custom.added[day.tpl];
  delete custom.order[day.tpl];
  // Run again with the remaining edits, so this day is made exactly as a rebuild would make it.
  const fresh = buildProgram(profile, program.priority, undefined, custom).days[index];
  if (fresh && fresh.tpl === day.tpl) program.days[index] = fresh;
}
