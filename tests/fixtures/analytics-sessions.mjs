// Только синтетические данные для тестов; совместимая форма существующего хранилища.
export function analyticsSession({ id = "test", startedAt = "2026-12-10T10:00:00Z", completedAt = "2026-12-10T11:00:00Z", completed = 1, skipped = 0, pending = 0 } = {}) {
  return { schemaVersion: 1, id, programId: "test-program", programVersion: 1, programName: "Тестовая тренировка",
    startedAt, completedAt, status: "completed", blocks: [{ id: "test-block", name: "Тестовый блок", exercises:
      [["completed", completed], ["skipped_pain", skipped], ["pending", pending]].filter(([, count]) => count > 0).map(([status, count]) => ({
        exerciseId: status, name: status, status: status === "skipped_pain" ? status : status === "completed" ? "completed" : "pending",
        skippedAt: status === "skipped_pain" ? completedAt : null, skipReason: status === "skipped_pain" ? "pain" : null,
        sets: Array.from({ length: count }, (_, index) => ({ id: `${status}-${index}`, number: index + 1,
          plannedReps: null, plannedDurationSeconds: null, actualReps: null, actualDurationSeconds: null,
          status, completedAt: status === "completed" ? completedAt : null }))
      })) }] };
}
