// History API holds optional navigation metadata, never workout results.
// Scroll events can arrive much faster than Safari permits replaceState calls.
export function createHistoryState({
  history = globalThis.history,
  location = globalThis.location,
  now = () => performance.now(),
  schedule = (callback, delay) => setTimeout(callback, delay),
  cancel = timer => clearTimeout(timer),
  report = error => console.warn('Не удалось сохранить состояние навигации:', error),
} = {}) {
  const interval = 500;
  const windowMs = 10_000;
  const maximumWrites = 40;
  let attempts = [];
  let blockedUntil = -Infinity;
  let lastScrollWrite = -Infinity;
  let timer = null;
  let pending = null;

  function stopTimer() {
    if (timer !== null) cancel(timer);
    timer = null;
  }

  function cancelPending() {
    stopTimer();
    pending = null;
  }

  function discardStale() {
    if (pending && pending.href !== location.href) cancelPending();
  }

  function available() {
    const time = now();
    attempts = attempts.filter(at => time - at < windowMs);
    return time >= blockedUntil && attempts.length < maximumWrites;
  }

  function replace(state, href) {
    if (!available()) return false;
    attempts.push(now());
    try {
      history.replaceState(state, '', href);
      return true;
    } catch (error) {
      // Other clients/document lifecycle can still cause an API refusal.
      // Back off without breaking rendering, navigation or storage operations.
      blockedUntil = now() + windowMs;
      report(error);
      return false;
    }
  }

  function flush() {
    stopTimer();
    discardStale();
    if (!pending) return true;
    const { route, top, href } = pending;
    if (history.state?.ironRoute === route && history.state.ironScroll === top) {
      pending = null;
      return true;
    }
    if (!replace({ ...history.state, ironRoute: route, ironScroll: top }, href)) return false;
    lastScrollWrite = now();
    pending = null;
    return true;
  }

  function saveScroll(route, top, immediate = false) {
    discardStale();
    if (route !== location.hash || !Number.isFinite(top)) return false;
    top = Math.max(0, top);
    pending = { href: location.href, route, top };
    if (history.state?.ironRoute === route && history.state.ironScroll === top) {
      cancelPending();
      return true;
    }
    if (immediate) return flush();
    // Keep the latest value in memory during backoff. Retry on a subsequent
    // interaction, not with an endless background timer while inactive.
    if (!available()) return false;
    if (timer === null) timer = schedule(flush, Math.max(0, interval - (now() - lastScrollWrite)));
    return true;
  }

  function readScroll(route) {
    discardStale();
    if (pending?.route === route) return pending.top;
    const state = history.state;
    return state?.ironRoute === route && Number.isFinite(state.ironScroll) ? Math.max(0, state.ironScroll) : undefined;
  }

  function replaceUrl(href) {
    discardStale();
    let url;
    try { url = new URL(href, location.href); } catch { return false; }
    if (url.origin !== new URL(location.href).origin) return false;
    if (url.href === location.href) return true;
    // URL writes stay synchronous: a delayed normalization must never replace
    // a newer route. View rendering uses its requested route even on refusal.
    cancelPending();
    return replace(history.state, url.href);
  }

  return { saveScroll, readScroll, replaceUrl, cancelPending };
}

// Shared by shell and library; importing it does not touch browser state.
let shared;
const current = () => shared ??= createHistoryState();
export const historyState = {
  saveScroll: (...args) => current().saveScroll(...args),
  readScroll: (...args) => current().readScroll(...args),
  replaceUrl: (...args) => current().replaceUrl(...args),
};

// pushState не вызывает hashchange. Сохраняем единый путь отрисовки и закрытия диалогов.
export function navigate(hash, win = window) {
  if (!hash.startsWith('#/')) return;
  const target = hash.replace(/^#\/progress(?=\?|$)/, '#/history');
  const oldURL = win.location.href;
  const newURL = new URL(target, oldURL).href;
  if (newURL === oldURL || hash === win.location.hash) return;
  try {
    win.history.pushState({ ironRoute: new URL(newURL).hash, ironScroll: 0 }, '', newURL);
  } catch {
    // При отказе History API остаётся обычный переход по фрагменту.
    win.location.hash = target;
    return;
  }
  win.dispatchEvent(new win.HashChangeEvent('hashchange', { oldURL, newURL }));
}

export function internalClick(event, link) {
  return !event.defaultPrevented && !event.button && !event.metaKey && !event.ctrlKey &&
    !event.shiftKey && !event.altKey && !link.hasAttribute('download') &&
    (!link.target || link.target === '_self') && link.getAttribute('href')?.startsWith('#/');
}
