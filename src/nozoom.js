// The app never zooms on touch screens. The viewport tag and `touch-action` in
// app.css cover most browsers; iOS Safari can ignore both for a two-finger pinch,
// so that gesture is cancelled here. Computers keep their normal browser zoom.
export function stopZoom(doc = document, touch = navigator.maxTouchPoints > 0) {
  if (!touch) return;
  const cancel = (e) => {
    if (e.cancelable) e.preventDefault();
  };
  ['gesturestart', 'gesturechange'].forEach((ev) => doc.addEventListener(ev, cancel, { passive: false }));
  doc.addEventListener(
    'touchmove',
    (e) => {
      if (e.touches.length > 1) cancel(e);
    },
    { passive: false },
  );
}
