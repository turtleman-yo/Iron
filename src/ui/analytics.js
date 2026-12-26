import { countsMarkup } from './actual.js';
import { historyCardMarkup } from "./history.js";
import { escapeHtml, formatDuration, formatDurationClock } from "./format.js";
import { analyticsHref } from "./routes.js";

const periods = { week: "Неделя", month: "Месяц", all: "Всё время" };

function metric(label, value, note, key) {
  return `<div class="metric-card"><dt>${label}</dt><dd data-metric="${key}">${value}</dd><dd class="metric-note">${note}</dd></div>`;
}

function regularityMarkup(stats) {
  const monthly = stats.chartUnit === "month";
  const fullDate = new Intl.DateTimeFormat("ru-RU", monthly ? { month: "long", year: "numeric" } : { day: "numeric", month: "long", year: "numeric" });
  const shortDate = new Intl.DateTimeFormat("ru-RU", monthly ? { month: "short", year: "2-digit" } : { day: "numeric", month: "short" });
  const maximum = stats.chart.reduce((value, bin) => Math.max(value, bin.activeDays), 0);
  const scale = Math.max(1, maximum);
  const slot = 336 / stats.chart.length;
  const width = Math.max(0.5, Math.min(20, slot * 0.62));
  const tickCount = Math.min(5, stats.chart.length);
  const ticks = new Set(Array.from({ length: tickCount }, (_, index) => tickCount === 1 ? 0
    : Math.round(index * (stats.chart.length - 1) / (tickCount - 1))));
  return `<section class="analytics-panel" aria-labelledby="regularity-title">
    <h2 id="regularity-title">Регулярность</h2>
    <p class="analytics-caption">${monthly ? "Дни с выполненными подходами по месяцам" : "День с выполненными подходами — 1, без них — 0"}</p>
    <svg class="regularity-chart" viewBox="0 0 360 120" role="img" aria-labelledby="regularity-title regularity-desc">
      <desc id="regularity-desc">${stats.activeDays} дней с выполненными подходами. ${monthly ? `Максимум за месяц: ${maximum}.` : "Две тренировки за один день считаются одним днём регулярности."} Значения доступны в списке под графиком.</desc>
      <line x1="12" y1="94" x2="348" y2="94" class="chart-baseline"/>
      ${stats.chart.map((bin, index) => {
        const x = 12 + slot * (index + 0.5);
        const height = bin.activeDays === 0 ? 2 : bin.activeDays / scale * 66;
        const label = shortDate.format(new Date(bin.startedAt));
        return `<rect class="chart-bar${bin.activeDays === 0 ? " is-empty" : ""}" x="${x - width / 2}" y="${94 - height}" width="${width}" height="${height}" rx="1"/>
          ${ticks.has(index) ? `<text x="${x}" y="114" text-anchor="${index === 0 ? "start" : index === stats.chart.length - 1 ? "end" : "middle"}">${escapeHtml(label)}</text>` : ""}`;
      }).join("")}
    </svg>
    <details class="chart-values"><summary>Значения графика</summary><dl>${stats.chart.map((bin) => `<div><dt>${escapeHtml(fullDate.format(new Date(bin.startedAt)))}</dt><dd>${bin.activeDays}</dd></div>`).join("")}</dl></details>
  </section>`;
}

export function analyticsMarkup(stats, period) {
  const header = `<h1 class="page-title analytics-title" tabindex="-1">Аналитика</h1>
    <nav class="period-tabs" aria-label="Период аналитики">${Object.entries(periods).map(([key, title]) => `<a href="${analyticsHref(key)}" ${key === period ? 'aria-current="page"' : ""}>${title}</a>`).join("")}</nav>
    <p class="analytics-caption">Календарные периоды · по дате начала занятия</p>`;
  if (stats === null) return `${header}<section class="empty-state"><h2>Аналитика недоступна</h2>
    <p>Не удалось прочитать или рассчитать результаты. Данные не изменены. Попробуйте открыть экран позже.</p><a class="primary-link" href="#/">На главный экран</a></section>`;
  const percent = stats.percent === null ? "—" : `${stats.percent}%`;
  const warning = stats.futureCount > 0 ? `<p class="notice" role="status">Есть занятия с будущей датой завершения: ${stats.futureCount}. Они пока не учтены. Проверьте часы устройства.</p>` : "";
  return `${header}${warning}
    <dl class="analytics-metrics">
      ${metric("Завершено занятий", stats.count, "Включая неполное выполнение", "sessions")}
      ${metric("Выполнение", percent, stats.planned === 0 ? "Нет назначений" : `${stats.completed} из ${stats.planned} подходов`, "percent")}
      ${metric("Дни с подходами", stats.activeDays, stats.count === 0 ? "Нет завершённых занятий" : `Из ${stats.elapsedDays} прошедших дней`, "days")}
      ${metric("Суммарное время", `<span aria-label="${formatDuration(stats.durationSeconds)}">${formatDurationClock(stats.durationSeconds)}</span>`, "Ч:мин:сек · включая перерывы", "duration")}
    </dl>
    ${stats.count === 0 ? `<section class="empty-state analytics-empty"><h2>Нет завершённых занятий за период</h2><p>Выберите другой период или вернитесь к тренировкам.</p><a class="primary-link" href="#/workouts">К тренировкам</a></section>` : `
      <section class="analytics-panel" aria-labelledby="assignments-title"><h2 id="assignments-title">Выполнение назначений</h2>
        <dl class="analytics-breakdown"><div><dt>Полностью</dt><dd data-stat="full">${stats.full}</dd></div>
          <div><dt>Неполностью</dt><dd data-stat="partial">${stats.partial}</dd></div>
          <div><dt>Из них без выполненных подходов</dt><dd data-stat="zero">${stats.zero}</dd></div>
          ${stats.noAssignments > 0 ? `<div><dt>Без назначений</dt><dd>${stats.noAssignments}</dd></div>` : ""}</dl>
        <h3 class="analytics-subtitle">Подходы · назначено ${stats.planned}</h3>
        ${stats.planned > 0 ? `<progress class="block-progress" value="${stats.completed}" max="${stats.planned}" aria-label="Выполнено ${stats.completed} из ${stats.planned} подходов"></progress>` : ""}
        ${countsMarkup(stats.sessions.flatMap(s=>s.blocks.flatMap(b=>b.exercises)))}<dl class="set-stats"><div><dt>По плану</dt><dd data-stat="completed">${stats.completed}</dd></div><div><dt>Пропущено</dt><dd data-stat="skipped">${stats.skipped}</dd></div><div><dt>Не выполнено</dt><dd data-stat="pending">${stats.pending}</dd></div></dl>
      </section>
      ${regularityMarkup(stats)}
      <section class="analytics-results" aria-labelledby="analytics-results-title"><div class="analytics-section-heading"><h2 id="analytics-results-title">Занятия за период</h2><a href="#/history">Вся история</a></div>
        <ol class="block-list">${stats.sessions.map((session) => historyCardMarkup(session, { from: "analytics", period })).join("")}</ol></section>`}`;
}
