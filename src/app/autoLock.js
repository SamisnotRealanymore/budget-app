// Locks the app when it hasn't been used for a while, or was in the background for a few minutes.
const MINUTE = 60 * 1000;
const HIDDEN_LIMIT = 5; // minutes in the background, at most

/**
 * @param {object} app
 * @param {() => boolean} app.isOpen
 * @param {() => number} app.minutes chosen in Settings
 * @param {() => void} app.lock
 * @param {() => void} app.resume back in the foreground and still open
 * @returns {() => void} call it to restart the countdown
 */
export function startAutoLock({ isOpen, minutes, lock, resume }) {
  let timer = null;
  let hiddenAt = 0;
  const restart = () => {
    clearTimeout(timer);
    if (isOpen()) timer = setTimeout(lock, minutes() * MINUTE);
  };
  for (const event of ['pointerdown', 'keydown', 'scroll', 'touchstart'])
    addEventListener(event, restart, { passive: true });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      hiddenAt = Date.now();
      return;
    }
    if (!isOpen()) return;
    // timers can be paused in the background, so check the clock too
    const tooLong = Date.now() - hiddenAt > Math.min(HIDDEN_LIMIT, minutes()) * MINUTE;
    if (hiddenAt && tooLong) lock();
    else resume();
  });
  return restart;
}
