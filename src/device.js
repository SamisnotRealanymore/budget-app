// Small settings kept on this device only (never synced). Browsers can refuse storage, for example
// in private windows. The app still works then, it just forgets the setting.
function attempt(work, fallback) {
  try {
    return work();
  } catch (e) {
    console.warn('This browser refused device storage', e);
    return fallback;
  }
}

export const readSetting = (key, fallback = '') => attempt(() => localStorage.getItem(key) ?? fallback, fallback);
export const writeSetting = (key, value) => attempt(() => localStorage.setItem(key, value));
export const removeSetting = (key) => attempt(() => localStorage.removeItem(key));

/** Hand a file to the person's downloads. */
export function saveFile(name, content, type = 'text/plain') {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([content], { type }));
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 2000);
}
