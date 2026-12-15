// UI geometry only: do not use visualViewport.height as the resting app height.
export function keyboardViewport({ layoutHeight, visualHeight, offsetTop = 0, scale = 1, restingHeight, editing }) {
  const keyboard = Boolean(editing && scale === 1 && visualHeight > 0 &&
    layoutHeight > 0 && visualHeight < restingHeight - 1);
  if (!keyboard) return { top: 0, bottom: 0, keyboard: false };
  const top = Math.max(0, Math.min(offsetTop, layoutHeight));
  return { top, bottom: Math.max(0, layoutHeight - top - visualHeight), keyboard: true };
}

export function mountViewport(shell, doc = document, win = window) {
  const viewport = win.visualViewport;
  if (!viewport) return () => {};
  let restingHeight = viewport.height;
  let frame = null;

  function update() {
    frame = null;
    let active = doc.activeElement;
    while (active?.shadowRoot?.activeElement) active = active.shadowRoot.activeElement;
    const editing = active?.matches('textarea, select, [contenteditable="true"], input:not([type="button"]):not([type="submit"]):not([type="reset"]):not([type="checkbox"]):not([type="radio"]):not([type="range"]):not([type="color"]):not([type="file"])');
    if (!editing && viewport.scale === 1) restingHeight = viewport.height;
    const geometry = keyboardViewport({
      layoutHeight: doc.documentElement.clientHeight,
      visualHeight: viewport.height,
      offsetTop: viewport.offsetTop,
      scale: viewport.scale,
      restingHeight,
      editing,
    });
    shell.style.setProperty('--keyboard-offset-top', `${geometry.top}px`);
    shell.style.setProperty('--keyboard-inset-bottom', `${geometry.bottom}px`);
    shell.dataset.keyboard = String(geometry.keyboard);
    if (geometry.keyboard) active.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
  function schedule() {
    if (frame === null) frame = win.requestAnimationFrame(update);
  }
  viewport.addEventListener('resize', schedule);
  viewport.addEventListener('scroll', schedule);
  win.addEventListener('resize', schedule);
  doc.addEventListener('focusin', schedule);
  doc.addEventListener('focusout', schedule);
  schedule();
  return () => {
    if (frame !== null) win.cancelAnimationFrame(frame);
    viewport.removeEventListener('resize', schedule);
    viewport.removeEventListener('scroll', schedule);
    win.removeEventListener('resize', schedule);
    doc.removeEventListener('focusin', schedule);
    doc.removeEventListener('focusout', schedule);
  };
}
