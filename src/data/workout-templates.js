import { recoveryProgram } from './recovery-program.js';
import { validateWorkoutTemplate } from '../domain/workout-template.js';

// Stable occurrence/prescription identities. Recovery assignments stay in their approved source.
const identities = [
  {
    "blockId": "shoulder-neck-scapula",
    "exerciseId": "scapular-push-up",
    "itemId": "2bbf446b-60de-409a-a68b-430992be41e8",
    "prescriptionIds": [
      "f1b9904e-800f-45e4-9e5f-5d23d2339f9b",
      "c582d3ae-3b21-45bd-95e0-21be30426faa"
    ]
  },
  {
    "blockId": "shoulder-neck-scapula",
    "exerciseId": "cat-cow",
    "itemId": "7bfd9a89-b8cf-40a8-9676-951d6197cb1f",
    "prescriptionIds": [
      "9a4f1596-e5e1-420c-be9c-dd8e0dfed55e",
      "3c334ae1-7110-4a40-aee9-e05f455bf8e7"
    ]
  },
  {
    "blockId": "shoulder-neck-scapula",
    "exerciseId": "chin-tuck",
    "itemId": "904685de-41b3-42a1-bb35-88b711e28b48",
    "prescriptionIds": [
      "7abbe45f-5b8a-4497-b9ee-38b4ed4ebe24",
      "26f1beee-8fb8-4f3d-aeb2-c8330db06f17"
    ]
  },
  {
    "blockId": "shoulder-neck-scapula",
    "exerciseId": "shoulder-external-rotation",
    "itemId": "ff2fca11-5f67-48d4-b6b8-f2fb1838a4bc",
    "prescriptionIds": [
      "558f4987-6f0f-4390-adb1-9d78b83b0178",
      "ee8688f1-724a-4bf9-9594-0942167234af"
    ]
  },
  {
    "blockId": "lower-back-pelvis",
    "exerciseId": "open-book",
    "itemId": "78090e70-6ba5-42ed-a67a-a675993bcc47",
    "prescriptionIds": [
      "3cf8e153-631c-44ec-8a0a-5a91969f9d39",
      "6a116604-945c-44d3-a8ae-311ea62274e8"
    ]
  },
  {
    "blockId": "lower-back-pelvis",
    "exerciseId": "dead-bug",
    "itemId": "886ba088-bfaa-4452-aca3-e248e01b19ed",
    "prescriptionIds": [
      "8128c181-f199-4894-96ea-ecd7ed742d83",
      "6a213416-6e46-412b-9bd8-c93d19ab926f"
    ]
  },
  {
    "blockId": "lower-back-pelvis",
    "exerciseId": "downward-facing-dog",
    "itemId": "459cd6b0-d790-44a4-9150-8147267e31a6",
    "prescriptionIds": [
      "258a6b23-e57f-4f83-a570-343a6d258cc0",
      "8ef29565-65fa-436c-bee7-112cc3507a0b"
    ]
  },
  {
    "blockId": "knee-ankle",
    "exerciseId": "glute-bridge",
    "itemId": "22694f29-338e-425f-8c39-28ff03270f57",
    "prescriptionIds": [
      "23c75313-f095-428d-b29c-a99fc1311482",
      "8063865d-d652-4be5-a5f8-31378d3dabc5"
    ]
  },
  {
    "blockId": "knee-ankle",
    "exerciseId": "straight-leg-raise",
    "itemId": "c327b72f-b30f-4472-b085-340f7dfc7ed4",
    "prescriptionIds": [
      "5d012bee-d9df-49ca-aa43-31572d9c0c44",
      "87180cf8-b785-41fc-81db-ab6a6469d75f"
    ]
  },
  {
    "blockId": "knee-ankle",
    "exerciseId": "knee-to-wall",
    "itemId": "e8a56664-2850-4c34-a75d-c6129517510d",
    "prescriptionIds": [
      "26c7b678-2400-462e-9a71-42d1f3a15b50",
      "e2c2218c-b0af-4dbf-b53e-2f1a13d4db5e"
    ]
  },
  {
    "blockId": "knee-ankle",
    "exerciseId": "single-leg-balance",
    "itemId": "c965d6d3-2a62-4d22-b2a6-58c1aab27bd3",
    "prescriptionIds": [
      "c535a252-4379-47d9-83ba-71ebd6548ed3",
      "e2818898-ffe1-460e-80a4-5b8a602443e4"
    ]
  },
  {
    "blockId": "knee-ankle",
    "exerciseId": "calf-raise",
    "itemId": "686f024d-fedc-4a10-a8ea-9c27a3372bff",
    "prescriptionIds": [
      "99707a0e-4dd8-43ca-966f-6eabc10bd704",
      "10883812-033f-4b1d-8e22-71b08459d827"
    ]
  }
];

export const recoveryTemplate = validateWorkoutTemplate({
  kind: 'workout-template', schemaVersion: 1, id: recoveryProgram.id, version: recoveryProgram.version,
  name: recoveryProgram.name, trainingProgramId: null,
  blocks: recoveryProgram.blocks.map(block => ({ id: block.id, name: block.name, items: block.exercises.map(item => {
    const identity = identities.find(record => record.blockId === block.id && record.exerciseId === item.exerciseId);
    if (!identity || identity.prescriptionIds.length !== item.sets) throw new Error('Recovery: missing stable identities.');
    return { id: identity.itemId, exerciseId: item.exerciseId, perSide: item.perSide ?? false,
      sets: identity.prescriptionIds.map(id => ({ id, reps: item.reps, durationSeconds: item.durationSeconds,
        weightKg: null, distanceMeters: null, restSeconds: null })) };
  }) })),
});

// Only implemented templates. Builder and LEGS do not get fake entries.
export const workoutTemplates = [recoveryTemplate];
export const resolveWorkoutTemplate = id => workoutTemplates.find(template => template.id === id) ?? null;
