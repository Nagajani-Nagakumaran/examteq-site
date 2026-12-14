// Storage is optional: practice must still work when the browser blocks it.
export function readStorage(key) {
  try { return globalThis.localStorage.getItem(key); } catch { return null; }
}

export function writeStorage(key, value) {
  try { globalThis.localStorage.setItem(key, value); } catch { /* optional persistence */ }
}

export function parsePracticeSettings(raw) {
  let saved;
  try { saved = JSON.parse(raw); } catch { return {}; }
  if (!saved || typeof saved !== 'object') return {};
  const settings = {};
  if (Array.isArray(saved.selected)) {
    const selected = [...new Set(saved.selected.filter(n => Number.isInteger(n) && n >= 1 && n <= 12))];
    if (selected.length) settings.selected = selected;
  }
  if (['mul', 'div', 'mix'].includes(saved.op)) settings.op = saved.op;
  if (['fill', 'mcq', 'mix'].includes(saved.mode)) settings.mode = saved.mode;
  if (['sequential', 'random'].includes(saved.order)) settings.order = saved.order;
  if ([10, 20, 30].includes(saved.goal)) settings.goal = saved.goal;
  return settings;
}

export function parsePersonalBest(raw) {
  const value = Number(raw);
  return Number.isInteger(value) && value >= 0 && value <= 30 ? value : 0;
}
