/**
 * Closes the on-screen keyboard after a search: the field keeps focus when the page under it changes,
 * and some Android WebViews (Android 14) then leave the keyboard open over the results.
 */
export function dismissKeyboard() {
  const el = document.activeElement;
  if (el instanceof HTMLElement && el !== document.body) el.blur();
}

/** onKeyDown for a field that searches as you type: Enter (the keyboard's search key) just closes the keyboard */
export function closeOnEnter(e: { key: string; preventDefault(): void }) {
  if (e.key !== 'Enter') return;
  e.preventDefault();
  dismissKeyboard();
}
