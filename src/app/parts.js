// Pieces shared by the sign-in screens and the account window.
import { esc } from '../html.js';

export const FACE_SVG =
  '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2"/><path d="M9 10v1M15 10v1M12 10v3h-1M9.5 15.5a3.5 3.5 0 0 0 5 0"/></svg>';
export function panel(inner) {
  return `<div class="auth"><form class="panel" novalidate>${inner}</form></div>`;
}
export const brand =
  '<div class="brand"><i aria-hidden="true"><svg viewBox="17 17 66 66" width="18" height="18" fill="currentColor"><rect x="20" y="42" width="60" height="16" rx="8" opacity=".35"/><rect x="20" y="42" width="36" height="16" rx="8"/><rect x="63" y="30" width="6" height="40" rx="3"/></svg></i>Budget</div>';
const G_LOGO =
  '<svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.6 5.4 2.6 13.2l7.9 6.2C12.4 13.6 17.7 9.5 24 9.5z"/><path fill="#4285F4" d="M46.1 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.4c-.5 2.9-2.2 5.3-4.6 7l7.4 5.7c4.3-4 6.9-9.9 6.9-17.2z"/><path fill="#FBBC05" d="M10.5 28.6c-.5-1.4-.8-3-.8-4.6s.3-3.2.8-4.6l-7.9-6.2C.9 16.6 0 20.2 0 24s.9 7.4 2.6 10.8l7.9-6.2z"/><path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.4-5.7c-2.1 1.4-4.8 2.3-8.5 2.3-6.3 0-11.6-4.1-13.5-9.8l-7.9 6.2C6.6 42.6 14.6 48 24 48z"/></svg>';
export const googleBtn = (view) =>
  `<button class="btn wide gbtn" type="button" data-a="google" ${view.busy ? 'disabled' : ''}>${G_LOGO}Continue with Google</button><div class="or"><span>or use email</span></div>`;
export const errBox = (view) => (view.error ? `<div class="err" role="alert">${esc(view.error)}</div>` : '');
export const okBox = (view) => (view.ok ? `<div class="ok" role="status">${esc(view.ok)}</div>` : '');
export const busyBtn = (view, label, busyLabel) =>
  `<button class="btn primary wide" type="submit" ${view.busy ? 'disabled' : ''}>${view.busy ? `<span class="spin"></span>${busyLabel}` : label}</button>`;
export const field = (id, label, type, attrs = '', hint = '') =>
  `<div class="field"><label for="${id}">${label}</label><input id="${id}" name="${id}" type="${type}" ${attrs}>${hint ? `<span class="hint">${hint}</span>` : ''}</div>`;

const LOCK_SVG =
  '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>';
export const lockNote = `<div class="lock-note">${LOCK_SVG}<span>Encrypted on your device. Only you can read it. <a href="/privacy.html">Privacy</a></span></div>`;
