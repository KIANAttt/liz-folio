// Shared preference store for the global studio skylight breathing backdrop.
// Enabled by default ('on') unless explicitly switched off by the user.

export const AMBIENT_STORAGE_KEY = 'archive-ambient';
export const AMBIENT_CHANGE_EVENT = 'archive:ambient-change';

/**
 * Returns whether the global breathing skylight ambient layer is currently enabled.
 */
export function isAmbientEnabled(): boolean {
  if (typeof window === 'undefined') return true;
  if (document.documentElement.getAttribute('data-ambient') === 'off') {
    return false;
  }
  try {
    return window.localStorage.getItem(AMBIENT_STORAGE_KEY) !== 'off';
  } catch {
    return true;
  }
}

/**
 * Updates `data-ambient`, persists the preference, and notifies listeners.
 */
export function setAmbientEnabled(enabled: boolean): boolean {
  if (typeof window === 'undefined') return enabled;
  document.documentElement.setAttribute('data-ambient', enabled ? 'on' : 'off');
  try {
    window.localStorage.setItem(AMBIENT_STORAGE_KEY, enabled ? 'on' : 'off');
  } catch {}
  window.dispatchEvent(
    new CustomEvent<{ enabled: boolean }>(AMBIENT_CHANGE_EVENT, { detail: { enabled } })
  );
  return enabled;
}

/**
 * Toggles the global breathing skylight ambient layer and returns the new state.
 */
export function toggleAmbient(): boolean {
  return setAmbientEnabled(!isAmbientEnabled());
}
