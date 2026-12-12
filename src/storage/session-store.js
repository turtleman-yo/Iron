import { createSession, findActiveSession } from "../domain/session.js";

export const SESSION_STORAGE_KEY = "iron:workout-sessions:v1";
const SCHEMA_VERSION = 1;

const text = (value) => typeof value === "string" && value.length > 0;
const date = (value) => text(value) && Number.isFinite(Date.parse(value));
const metric = (value) => value === null || (Number.isInteger(value) && value > 0);
const actual = (value) => value === null || (Number.isInteger(value) && value >= 0);
const unique = (values) => new Set(values).size === values.length;

function assertSession(session) {
  const valid = session && session.schemaVersion === SCHEMA_VERSION && text(session.id) &&
    text(session.programId) && Number.isInteger(session.programVersion) && session.programVersion > 0 &&
    text(session.programName) && date(session.startedAt) && Array.isArray(session.blocks) &&
    (session.status === "in_progress" && session.completedAt === null ||
      session.status === "completed" && date(session.completedAt) && Date.parse(session.completedAt) >= Date.parse(session.startedAt));
  if (!valid) throw new Error("Повреждённая запись занятия.");
  const blockIds = [];
  const setIds = [];
  for (const block of session.blocks) {
    if (!block || !text(block.id) || !text(block.name) || !Array.isArray(block.exercises)) {
      throw new Error("Повреждённый блок занятия.");
    }
    blockIds.push(block.id);
    const exerciseIds = [];
    for (const exercise of block.exercises) {
      if (!exercise || !text(exercise.exerciseId) || !text(exercise.name) || !Array.isArray(exercise.sets)) {
        throw new Error("Повреждённое упражнение занятия.");
      }
      exerciseIds.push(exercise.exerciseId);
      // Дополнительные поля есть у новых снимков; старые читаются без миграции.
      if ((Object.hasOwn(exercise, "perSide") && typeof exercise.perSide !== "boolean") ||
        (exercise.technique != null && !["start", "movement", "mistakes", "precautions"].every((field) => text(exercise.technique[field]))) ||
        (exercise.warning != null && !text(exercise.warning))) {
        throw new Error("Повреждённые инструкции или признак сторон упражнения.");
      }
      for (const [index, set] of exercise.sets.entries()) {
        if (!set || !text(set.id) || set.number !== index + 1 || !metric(set.plannedReps) ||
          !metric(set.plannedDurationSeconds) || !actual(set.actualReps) || !actual(set.actualDurationSeconds) ||
          !["pending", "completed", "skipped_pain"].includes(set.status) ||
          (set.status === "completed" ? !date(set.completedAt) : set.completedAt !== null)) {
          throw new Error("Повреждённый подход занятия.");
        }
        setIds.push(set.id);
      }
      const completed = exercise.sets.filter((set) => set.status === "completed").length;
      const skipped = exercise.sets.filter((set) => set.status === "skipped_pain").length;
      const expected = skipped > 0 ? "skipped_pain"
        : completed > 0 && completed === exercise.sets.length ? "completed" : completed > 0 ? "in_progress" : "pending";
      if (exercise.status !== expected || (skipped > 0
        ? exercise.skipReason !== "pain" || !date(exercise.skippedAt) || completed + skipped !== exercise.sets.length
        : exercise.skipReason !== null || exercise.skippedAt !== null)) {
        throw new Error("Несогласованные статусы упражнения.");
      }
    }
    if (!unique(exerciseIds)) throw new Error("Повторяющиеся упражнения в блоке.");
  }
  if (!unique(blockIds) || !unique(setIds)) throw new Error("Повторяющиеся идентификаторы в занятии.");
}

function planSnapshot(session) {
  return JSON.stringify([session.id, session.programId, session.programVersion, session.programName, session.startedAt,
    session.blocks.map((block) => [block.id, block.name, block.exercises.map((exercise) => [exercise.exerciseId,
      exercise.name, Object.hasOwn(exercise, "perSide"), exercise.perSide,
      Object.hasOwn(exercise, "technique"), exercise.technique, Object.hasOwn(exercise, "warning"), exercise.warning,
      exercise.sets.map((set) => [set.id, set.number, set.plannedReps, set.plannedDurationSeconds])])])]);
}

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
  data.sessions.forEach(assertSession);
  const activePrograms = data.sessions.filter((session) => session.status === "in_progress").map((session) => session.programId);
  if (!unique(activePrograms)) throw new Error("Для программы уже существует активное занятие.");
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
  const previous = loadSessions(storage);
  for (const saved of previous) {
    const next = sessions.find((session) => session.id === saved.id);
    if (!next) throw new Error("Удаление сохранённого занятия запрещено.");
    if (saved.status === "completed" && JSON.stringify(saved) !== JSON.stringify(next)) {
      throw new Error("Завершённое занятие нельзя перезаписать.");
    }
    if (planSnapshot(saved) !== planSnapshot(next)) {
      throw new Error("Снимок программы и дата начала не должны изменяться.");
    }
  }
  storage.setItem(SESSION_STORAGE_KEY, JSON.stringify(data));
}

export function startOrResumeSession(program, catalog, storage = globalThis.localStorage) {
  const sessions = loadSessions(storage);
  const active = findActiveSession(sessions, program.id);
  if (active) return active;
  const session = createSession(program, catalog);
  saveSessions([...sessions, session], storage);
  return session;
}

export function updateActiveSession(id, update, storage = globalThis.localStorage) {
  const sessions = loadSessions(storage);
  const saved = sessions.find((session) => session.id === id);
  if (!saved || saved.status !== "in_progress") throw new Error("Активное занятие недоступно или уже завершено.");
  const candidate = structuredClone(saved);
  update(candidate);
  saveSessions(sessions.map((session) => session.id === id ? candidate : session), storage);
  return candidate;
}

