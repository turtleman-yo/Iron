import test from 'node:test';
import assert from 'node:assert/strict';
import { keyboardViewport } from '../src/ui/viewport.js';

test('постоянная разница layout/visual viewport не уменьшает оболочку и не создаёт нижнюю полосу', () => {
  const resting = { layoutHeight: 844, visualHeight: 797, restingHeight: 797, scale: 1 };
  assert.deepEqual(keyboardViewport({ ...resting, editing: false }), { top: 0, bottom: 0, keyboard: false });
  assert.deepEqual(keyboardViewport({ ...resting, editing: true }), { top: 0, bottom: 0, keyboard: false });
});

test('overlay-клавиатура учитывает видимую область и её смещение', () => {
  assert.deepEqual(keyboardViewport({ layoutHeight: 844, visualHeight: 480, offsetTop: 40, restingHeight: 797, editing: true }),
    { top: 40, bottom: 324, keyboard: true });
});

test('если браузер уже уменьшил layout viewport, клавиатура не вычитается второй раз', () => {
  assert.deepEqual(keyboardViewport({ layoutHeight: 480, visualHeight: 480, restingHeight: 797, editing: true }),
    { top: 0, bottom: 0, keyboard: true });
});

test('закрытие клавиатуры и масштабирование возвращают полную геометрию оболочки', () => {
  const metrics = { layoutHeight: 844, visualHeight: 480, restingHeight: 797, editing: true };
  assert.deepEqual(keyboardViewport({ ...metrics, editing: false }), { top: 0, bottom: 0, keyboard: false });
  assert.deepEqual(keyboardViewport({ ...metrics, scale: 2 }), { top: 0, bottom: 0, keyboard: false });
  assert.deepEqual(keyboardViewport({ ...metrics, visualHeight: 797 }), { top: 0, bottom: 0, keyboard: false });
});
