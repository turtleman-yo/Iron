// null означает «не определено», а не нулевую нагрузку.
export const recoveryProgram = {
  schemaVersion: 1,
  id: "recovery",
  version: 2,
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
        { exerciseId: "open-book", sets: 2, reps: 8, durationSeconds: null, perSide: true },
        { exerciseId: "dead-bug", sets: 2, reps: 8, durationSeconds: null, perSide: true },
        { exerciseId: "downward-facing-dog", sets: 2, reps: null, durationSeconds: 20 },
      ],
    },
    {
      id: "knee-ankle",
      name: "Колено и голеностоп",
      exercises: [
        { exerciseId: "glute-bridge", sets: 2, reps: 12, durationSeconds: null },
        { exerciseId: "straight-leg-raise", sets: 2, reps: 10, durationSeconds: null, perSide: true },
        { exerciseId: "knee-to-wall", sets: 2, reps: 10, durationSeconds: null, perSide: true },
        { exerciseId: "single-leg-balance", sets: 2, reps: null, durationSeconds: 30, perSide: true },
        { exerciseId: "calf-raise", sets: 2, reps: 15, durationSeconds: null },
      ],
    },
  ],
};

