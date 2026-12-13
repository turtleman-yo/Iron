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
