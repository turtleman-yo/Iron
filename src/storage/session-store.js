import { newExtra, recordResult, parseActual } from '../domain/actual.js';
import { createSession, findActiveSession, updateExerciseStatus } from "../domain/session.js";
import { validatePlan } from '../domain/builder.js';
import { savedPrescription, assertPrescription, WORKOUT_MODEL_VERSION } from '../domain/workout-template.js';
import { MODES, MODE_UNITS, CATEGORIES } from '../domain/exercise-catalog.js';

export const SESSION_STORAGE_KEY = "iron:workout-sessions:v1";
const SCHEMA_VERSION = 1;

const text = (value) => typeof value === "string" && value.length > 0;
const date = (value) => text(value) && Number.isFinite(Date.parse(value));
const metric = (value) => value === null || (Number.isInteger(value) && value > 0);
const actual = (value) => value === null || (Number.isInteger(value) && value >= 0);
const unique = (values) => new Set(values).size === values.length;
const quantity = value => value === null || typeof value === 'number' && Number.isFinite(value) && value >= 0;

export class ActiveSessionConflictError extends Error {
  constructor(session) {
    super(`Уже есть активное занятие «${session.programName}». Продолжите или явно завершите его перед новым.`);
    this.name = 'ActiveSessionConflictError';
    this.sessionId = session.id;
  }
}

function assertSession(session) {
  const valid = session && session.schemaVersion === SCHEMA_VERSION && text(session.id) &&
    text(session.programId) && Number.isInteger(session.programVersion) && session.programVersion > 0 &&
    text(session.programName) && date(session.startedAt) && Array.isArray(session.blocks) &&
    (session.status === "in_progress" && session.completedAt === null ||
      session.status === "completed" && date(session.completedAt) && Date.parse(session.completedAt) >= Date.parse(session.startedAt));
  if (!valid) throw new Error("Повреждённая запись занятия.");
  const unified = Object.hasOwn(session, 'workoutModelVersion');
  if (unified && (session.workoutModelVersion !== WORKOUT_MODEL_VERSION || session.templateId !== session.programId ||
    session.templateVersion !== session.programVersion || !Number.isSafeInteger(session.templateVersion) || !(session.trainingProgramId === null || text(session.trainingProgramId)))) throw new Error('Неизвестная модель тренировки.');
  const blockIds = [];
  const setIds = [];
  const itemIds = [], prescriptionIds = [];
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
      if (unified) {
        const units = exercise.measurementMode == null ? null : MODE_UNITS[exercise.measurementMode];
        if (typeof exercise.perSide !== 'boolean') throw new Error('Повреждённые инструкции или признак сторон упражнения.');
        if ([exercise.primaryMuscles, exercise.secondaryMuscles, exercise.equipment].some(value => value != null && (!Array.isArray(value) || !value.every(text))) ||
          ![null, true, false].includes(exercise.unilateral) || !(exercise.notes === null || typeof exercise.notes === 'string')) throw new Error('Повреждённые метаданные упражнения.');
        if (!text(exercise.itemId) || exercise.itemId === exercise.exerciseId || !exercise.sets.length || !['builtin', 'custom'].includes(exercise.origin) ||
          !(exercise.exerciseVersion === null || Number.isSafeInteger(exercise.exerciseVersion) && exercise.exerciseVersion > 0) ||
          !(exercise.category === null || Object.hasOwn(CATEGORIES, exercise.category)) ||
          !(exercise.measurementMode === null || Object.hasOwn(MODES, exercise.measurementMode)) ||
          (units === null ? exercise.units !== null : !exercise.units || Object.keys(exercise.units).length !== Object.keys(units).length ||
            !Object.entries(units).every(([key, value]) => exercise.units[key] === value))) throw new Error('Повреждённый снимок упражнения.');
        itemIds.push(exercise.itemId);
      }
      // Дополнительные поля есть у новых снимков; старые читаются без миграции.
      if ((Object.hasOwn(exercise, "perSide") && typeof exercise.perSide !== "boolean") ||
        (exercise.technique != null && !(unified && typeof exercise.technique === 'string') && !["start", "movement", "mistakes", "precautions"].every((field) => text(exercise.technique[field]))) ||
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
        if (unified) {
          if (Object.hasOwn(exercise, 'load')) validatePlan(exercise, savedPrescription(exercise, set));
          assertPrescription({ id: set.prescriptionId, reps: set.plannedReps, durationSeconds: set.plannedDurationSeconds,
            weightKg: set.plannedWeightKg, distanceMeters: set.plannedDistanceMeters, restSeconds: set.plannedRestSeconds }, exercise.measurementMode);
          if (!Object.hasOwn(set, 'plannedWeightKg') || !Object.hasOwn(set, 'plannedDistanceMeters') || !Object.hasOwn(set, 'plannedRestSeconds') ||
            !quantity(set.plannedWeightKg) || !quantity(set.plannedDistanceMeters) || !metric(set.plannedRestSeconds) ||
            !quantity(set.actualWeightKg) || !quantity(set.actualDistanceMeters)) throw new Error('Повреждённые показатели подхода.');
          prescriptionIds.push(set.prescriptionId);
          if (exercise.units && Object.entries({ reps: 'actualReps', duration: 'actualDurationSeconds', weight: 'actualWeightKg', distance: 'actualDistanceMeters' })
            .some(([unit, field]) => !Object.hasOwn(exercise.units, unit) && set[field] !== null)) throw new Error('Фактические показатели не соответствуют режиму измерения.');
        }
      }
      validateResults(exercise, setIds);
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
    if (!unified && !unique(exerciseIds)) throw new Error("Повторяющиеся упражнения в блоке.");
  }
  if (!unique(blockIds) || !unique(setIds)) throw new Error("Повторяющиеся идентификаторы в занятии.");
  if (unified && (!unique(itemIds) || !unique(prescriptionIds))) throw new Error('Повторяющиеся ID элементов или назначений.');
}

function validateResults(item, ids) {
  const fail = () => { throw new Error('Повреждены результаты занятия.'); };
  if (item.extraSets !== undefined && !Array.isArray(item.extraSets)) fail();
  const extra = [...(item.extraSets ?? [])];
  if (item.extraDraft !== undefined) {
    if (item.extraDraft?.status !== 'pending') fail();
    extra.push(item.extraDraft);
  }
  for (const s of extra) {
    if (!s || !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(s.id) ||
        s.itemId !== (item.itemId ?? item.exerciseId) || !['work','warmup'].includes(s.type) ||
        Object.keys(s).some(k=>k.startsWith('planned') || k==='prescriptionId') ||
        !(s.status==='pending' && s.completedAt===null || s.status==='completed' && date(s.completedAt)) ||
        !quantity(s.actualDistanceMeters) || (s.actualDistanceMeters!=null && !item.units?.distance)) fail();
    ids.push(s.id);
  }
  for (const s of [...item.sets,...extra]) {
    if (s.factDraft !== undefined && (!s.factDraft || typeof s.factDraft!=='object' ||
        Array.isArray(s.factDraft) || Object.entries(s.factDraft).some(([k,v]) =>
          !['type','actualBand','actualWeightKg','actualDurationSeconds','actualReps'].includes(k) || typeof v!=='string'))) fail();
    if (!extra.includes(s) && s.resultOrder===undefined && s.actualBand===undefined) continue;
    if (s.resultOrder!==undefined && (!Number.isSafeInteger(s.resultOrder)||s.resultOrder<1)) fail();
    const parsed=parseActual(item,s,s);
    for (const k of ['actualReps','actualWeightKg','actualDurationSeconds','actualBand'])
      if ((s[k]??null)!==(parsed[k]??null)) fail();
  }
}

function planSnapshot(session) {
  const plan = structuredClone(session);
  delete plan.status; delete plan.completedAt;
  for (const block of plan.blocks) for (const item of block.exercises) {
    delete item.extraDraft;
    delete item.extraSets;
    delete item.status; delete item.skippedAt; delete item.skipReason;
    for (const set of item.sets) for (const key of ['factDraft','resultOrder','actualBand','status', 'completedAt', 'actualReps', 'actualDurationSeconds', 'actualWeightKg', 'actualDistanceMeters']) delete set[key];
  }
  return JSON.stringify(plan);
}

function assertEnvelope(data, verified) {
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
  const byId = new Map(data.sessions.map(session => [session.id, session]));
  if (byId.size !== data.sessions.length) {
    throw new Error("История содержит повторяющиеся идентификаторы занятий.");
  }
  // Только исходные объекты этой операции уже проверены. Изменяем отдельную копию.
  for (const session of data.sessions) {
    if (verified?.get(session.id) !== session) assertSession(session);
  }
  const activePrograms = data.sessions.filter((session) => session.status === "in_progress").map((session) => session.programId);
  if (!unique(activePrograms)) throw new Error("Для программы уже существует активное занятие.");
  return byId;
}

function readHistory(storage) {
  const raw = storage.getItem(SESSION_STORAGE_KEY);
  const data = raw === null ? { schemaVersion: SCHEMA_VERSION, sessions: [] } : JSON.parse(raw);
  return { raw, data, byId: assertEnvelope(data) };
}

export function loadSessions(storage = globalThis.localStorage) {
  return readHistory(storage).data.sessions;
}

export function saveSessions(sessions, storage = globalThis.localStorage) {
  writeHistory(storage, readHistory(storage), sessions);
}

function writeHistory(storage, history, sessions) {
  const previous = history.data.sessions;
  const data = { ...history.data, sessions };
  const byId = assertEnvelope(data, history.byId);
  const existingActive = new Set(previous.filter(session => session.status === 'in_progress').map(session => session.id));
  const nextActive = sessions.filter(session => session.status === 'in_progress');
  if (nextActive.some(session => !existingActive.has(session.id)) && nextActive.length > 1) throw new Error('Уже существует активное занятие.');
  for (const saved of previous) {
    const next = byId.get(saved.id);
    if (!next) throw new Error("Удаление сохранённого занятия запрещено.");
    if (next === saved) continue;
    if (saved.status === "completed") {
      if (JSON.stringify(saved) !== JSON.stringify(next)) throw new Error("Завершённое занятие нельзя перезаписать.");
      continue;
    }
    for (const block of saved.blocks) for (const item of block.exercises) {
      if (!item.extraSets?.length) continue;
      const after = next.blocks.find(b=>b.id===block.id)?.exercises.find(i=>(i.itemId??i.exerciseId)===(item.itemId??item.exerciseId));
      if (item.extraSets.some((set,index)=>after?.extraSets?.[index]?.id!==set.id))
        throw new Error('Нельзя удалить или перенести дополнительный подход.');
    }
    if (planSnapshot(saved) !== planSnapshot(next)) {
      throw new Error("Снимок программы и дата начала не должны изменяться.");
    }
  }
  const raw = JSON.stringify(data);
  if (storage.getItem(SESSION_STORAGE_KEY) !== history.raw) throw new Error("История изменилась. Обновите страницу.");
  storage.setItem(SESSION_STORAGE_KEY, raw);
}

export function startOrResumeSession(program, catalog, storage = globalThis.localStorage) {
  const history = readHistory(storage);
  const { sessions } = history.data;
  const active = findActiveSession(sessions, program.id);
  if (active) return active;
  const other = sessions.find(session => session.status === 'in_progress');
  if (other) throw new ActiveSessionConflictError(other);
  const session = createSession(program, catalog);
  writeHistory(storage, history, [...sessions, session]);
  return session;
}

export function updateActiveSession(id, update, storage = globalThis.localStorage) {
  const history = readHistory(storage);
  const { sessions } = history.data;
  const saved = history.byId.get(id);
  if (!saved || saved.status !== "in_progress") throw new Error("Активное занятие недоступно или уже завершено.");
  const candidate = structuredClone(saved);
  update(candidate);
  writeHistory(storage, history, sessions.map(session => session === saved ? candidate : session));
  return candidate;
}


// Resolve the occurrence and the set again inside the same read/validate/write operation.
export function updateResult(sessionId, blockId, itemId, id, action, draft, storage = globalThis.localStorage) {
  return updateActiveSession(sessionId, session => {
    const item = session.blocks.find(b=>b.id===blockId)?.exercises.find(i=>(i.itemId ?? i.exerciseId)===itemId);
    if (!item || item.status==='skipped_pain') throw new Error('Подход недоступен.');
    const planned = item.sets.find(s=>s.id===id);
    const saved = planned ?? item.extraSets?.find(s=>s.id===id);
    const fresh = !saved && id===item.extraDraft?.id;
    if (!saved && !fresh && action!=='add') throw new Error('Обновите занятие.');
    if (action==='add') {
      if (!item.extraDraft) item.extraDraft=newExtra(item);
      return;
    }
    const set = saved ?? item.extraDraft;
    if (action==='discard') {
      if (fresh) delete item.extraDraft;
      else delete set.factDraft;
    } else if (action==='draft') {
      set.factDraft=structuredClone(draft);
    } else if (action==='undo' && saved?.status==='completed') {
      saved.status='pending';
      saved.completedAt=null;
      delete saved.factDraft;
    } else if (action==='save' || action==='none') {
      if (!planned) set.type=draft.type;
      recordResult(item,set,draft,action==='none');
      if (fresh) {
        (item.extraSets ??= []).push(set);
        delete item.extraDraft;
      }
    } else throw new Error('Недоступная операция.');
    updateExerciseStatus(item);
  },storage);
}
