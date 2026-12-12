// Только модель данных: переходы статусов появятся вместе с интерфейсом занятия.
export function createSession(program, catalog) {
  const exercisesById = new Map(catalog.map((exercise) => [exercise.id, exercise]));

  return {
    schemaVersion: 1,
    id: globalThis.crypto.randomUUID(),
    programId: program.id,
    programVersion: program.version,
    programName: program.name,
    startedAt: new Date().toISOString(),
    completedAt: null,
    status: "in_progress",
    blocks: program.blocks.map((block) => ({
      id: block.id,
      name: block.name,
      exercises: block.exercises.map((prescription) => {
        const exercise = exercisesById.get(prescription.exerciseId);
        if (!exercise) {
          throw new Error(`Неизвестное упражнение: ${prescription.exerciseId}`);
        }

        return {
          exerciseId: exercise.id,
          name: exercise.name,
          status: "pending",
          skippedAt: null,
          skipReason: null,
          sets: Array.from({ length: prescription.sets }, (_, index) => ({
            id: `${exercise.id}-set-${index + 1}`,
            number: index + 1,
            plannedReps: prescription.reps,
            plannedDurationSeconds: prescription.durationSeconds,
            actualReps: null,
            actualDurationSeconds: null,
            status: "pending",
            completedAt: null,
          })),
        };
      }),
    })),
  };
}

