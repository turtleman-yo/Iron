export const SESSION_STORAGE_KEY = "iron:workout-sessions:v1";
const SCHEMA_VERSION = 1;

function assertEnvelope(data) {
  if (
    !data ||
    data.schemaVersion !== SCHEMA_VERSION ||
    !Array.isArray(data.sessions) ||
    data.sessions.some((session) =>
      !session || session.schemaVersion !== SCHEMA_VERSION ||
      typeof session.id !== "string" || !session.id || !Array.isArray(session.blocks)
    )
  ) {
    throw new Error("Неизвестный или повреждённый формат истории занятий.");
  }
  const ids = data.sessions.map((session) => session.id);
  if (new Set(ids).size !== ids.length) {
    throw new Error("История содержит повторяющиеся идентификаторы занятий.");
  }
}

export function loadSessions(storage = globalThis.localStorage) {
  const raw = storage.getItem(SESSION_STORAGE_KEY);
  if (raw === null) return [];

  const data = JSON.parse(raw);
  assertEnvelope(data);
  return data.sessions;
}

export function saveSessions(sessions, storage = globalThis.localStorage) {
  const data = { schemaVersion: SCHEMA_VERSION, sessions };
  assertEnvelope(data);
  // Не перезаписываем повреждённую или более новую историю молча.
  loadSessions(storage);
  storage.setItem(SESSION_STORAGE_KEY, JSON.stringify(data));
}

