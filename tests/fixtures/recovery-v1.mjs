import { createSession } from "../../src/domain/session.js";

// Стабильный каталог: нагрузка хранится в шаблоне программы.
export const legacyExercises = [
  { id: "scapular-push-up", name: "Лопаточные отжимания" },
  { id: "cat-cow", name: "Кошка-корова" },
  { id: "chin-tuck", name: "Втягивание подбородка" },
  { id: "shoulder-external-rotation", name: "Наружная ротация плеча" },
  { id: "open-book", name: "Открытая книга" },
  { id: "dead-bug", name: "Мёртвый жук" },
  { id: "downward-facing-dog", name: "Собака мордой вниз" },
];


// null означает «не определено», а не нулевую нагрузку.
export const legacyProgram = {
  schemaVersion: 1,
  id: "recovery",
  version: 1,
  name: "Восстановление",
  blocks: [
    {
      id: "shoulder-neck-scapula",
      name: "Плечо, шея и лопатка",
      exercises: [
        { exerciseId: "scapular-push-up", sets: 2, reps: 10, durationSeconds: null },
        { exerciseId: "cat-cow", sets: 2, reps: 10, durationSeconds: null },
        { exerciseId: "chin-tuck", sets: 2, reps: 10, durationSeconds: null },
        { exerciseId: "shoulder-external-rotation", sets: 2, reps: 12, durationSeconds: null },
      ],
    },
    {
      id: "lower-back-pelvis",
      name: "Поясница и таз",
      exercises: [
        { exerciseId: "open-book", sets: 2, reps: null, durationSeconds: null },
        { exerciseId: "dead-bug", sets: 2, reps: null, durationSeconds: null },
        { exerciseId: "downward-facing-dog", sets: 2, reps: null, durationSeconds: null },
      ],
    },
    {
      id: "knee-ankle",
      name: "Колено и голеностоп",
      exercises: [],
    },
  ],
};


// Точная форма снимка этапа 4: дополнительных полей в нём ещё не было.
export function createLegacySession() {
  const session = createSession(legacyProgram, legacyExercises);
  for (const block of session.blocks) for (const exercise of block.exercises) {
    delete exercise.perSide;
    delete exercise.technique;
    delete exercise.warning;
  }
  return session;
}
