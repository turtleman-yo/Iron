export function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[character]);
}

let sessionDateFormatter;
let sessionTimeZone;
export function formatSessionDate(value) {
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  if (!sessionDateFormatter || zone !== sessionTimeZone) {
    sessionTimeZone = zone;
    sessionDateFormatter = new Intl.DateTimeFormat("ru-RU", {
      day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: zone,
    });
  }
  return sessionDateFormatter.format(new Date(value));
}

export function formatDuration(seconds) {
  const hours = Math.floor(seconds / 3600);
  return `${hours ? `${hours} ч ` : ""}${Math.floor(seconds % 3600 / 60)} мин ${seconds % 60} сек`;
}

export function formatDurationClock(seconds) {
  return `${Math.floor(seconds / 3600)}:${String(Math.floor(seconds % 3600 / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
}

export function formatDurationShort(seconds) {
  if (!Number.isFinite(seconds) || seconds < 0) return '—';
  const minutes = Math.floor(seconds / 60), hours = Math.floor(minutes / 60);
  if (!minutes) return 'Меньше минуты';
  return hours ? `${hours} ч ${String(minutes % 60).padStart(2, '0')} мин` : `${minutes} мин`;
}
