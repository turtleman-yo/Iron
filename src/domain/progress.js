// Чтение существующего снимка, без изменения сессии и назначений.
export function getBlockProgress(block, session = null) {
  const savedBlock = session?.blocks.find((item) => item.id === block.id);
  let total = 0;
  let completed = 0;
  let skipped = 0;

  for (const prescription of block.exercises) {
    total += prescription.sets;
    const savedExercise = savedBlock?.exercises.find((item) => item.exerciseId === prescription.exerciseId);
    const sets = savedExercise?.sets.slice(0, prescription.sets) ?? [];
    completed += sets.filter((set) => set.status === "completed").length;
    skipped += sets.filter((set) => set.status === "skipped_pain").length;
  }

  return { total, completed, skipped, percent: total === 0 ? 0 : Math.round(completed / total * 100) };
}
