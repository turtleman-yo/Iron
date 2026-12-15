import { ANALYTICS_PERIODS } from "../domain/analytics.js";

export function normalizePeriod(period) {
  return ANALYTICS_PERIODS.includes(period) ? period : "month";
}

export function analyticsHref(period = "month") {
  return `#/analytics?period=${normalizePeriod(period)}`;
}

export function resultHref(id, context = {}) {
  const query = context.from === "analytics"
    ? `from=analytics&period=${normalizePeriod(context.period)}` : "from=history";
  return `#/session/${encodeURIComponent(id)}/summary?${query}`;
}

export function withTheme(href, theme) {
  const [path, query] = href.split('?');
  const params = new URLSearchParams(query);
  params.set('theme', theme === 'light' ? 'light' : 'dark');
  return `${path}?${params}`;
}

export function parseAppRoute(hash = '') {
  const [rawPath, query = ''] = hash.split('?');
  const path = rawPath || '#/';
  const params = new URLSearchParams(query);
  const base = { path, params, period: normalizePeriod(params.get('period')), theme: params.get('theme') };
  const routes = { '#/': ['home','home'], '#/workouts': ['workouts','workouts'], '#/workouts/recovery': ['recovery','workouts'], '#/progress': ['progress','progress'], '#/history': ['history','progress'], '#/analytics': ['analytics','progress'], '#/settings': ['settings','settings'] };
  if (routes[path]) return { ...base, name: routes[path][0], section: routes[path][1] };
  for (const [pattern, name, section] of [
    [/^#\/recovery\/([^/]+)$/, 'block', 'workouts'],
    [/^#\/session\/([^/]+)\/summary$/, 'result', 'progress'],
    [/^#\/exercises(?:\/(new|[^/]+)(?:\/edit)?)?$/, 'library', 'workouts'],
  ]) {
    const match = path.match(pattern);
    if (match) {
      try {
        const id = match[1] === undefined ? null : decodeURIComponent(match[1]);
        if (id?.includes('/') || /[\u0000-\u001f]/.test(id ?? '')) break;
        return { ...base, name, section, id };
      } catch { break; }
    }
  }
  return { ...base, name: 'not-found', section: null };
}
