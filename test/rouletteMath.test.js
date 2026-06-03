import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateWinnerRotation,
  getWheelLabelFontSize,
  isWinnerVisible,
  normalizeDegrees,
  shouldDelayCompletedReveal,
} from '../public/rouletteMath.js';

function landedAngle(candidateAngle, rotation) {
  return normalizeDegrees(candidateAngle + rotation);
}

test('calculateWinnerRotation lands the selected segment at the 12 o’clock pointer', () => {
  const targetDeg = 135;
  const rotation = calculateWinnerRotation({ currentRotation: 0, targetDeg });

  assert.equal(landedAngle(targetDeg, rotation), 0);
  assert.ok(rotation > 0);
});

test('calculateWinnerRotation remains absolute across repeated spins', () => {
  const firstWinnerDeg = 45;
  const secondWinnerDeg = 135;

  const firstRotation = calculateWinnerRotation({ currentRotation: 0, targetDeg: firstWinnerDeg });
  const secondRotation = calculateWinnerRotation({ currentRotation: firstRotation, targetDeg: secondWinnerDeg });

  assert.equal(landedAngle(firstWinnerDeg, firstRotation), 0);
  assert.equal(landedAngle(secondWinnerDeg, secondRotation), 0);
  assert.ok(secondRotation > firstRotation);
});

test('calculateWinnerRotation can hydrate completed state without extra turns', () => {
  const targetDeg = 225;
  const rotation = calculateWinnerRotation({ currentRotation: 0, targetDeg, extraTurns: 0 });

  assert.equal(rotation, 135);
  assert.equal(landedAngle(targetDeg, rotation), 0);
});

test('isWinnerVisible only reveals the winner after roulette completion', () => {
  const winnerId = 'candidate-2';

  assert.equal(isWinnerVisible({ status: 'idle', winnerId }, winnerId), false);
  assert.equal(isWinnerVisible({ status: 'spinning', winnerId }, winnerId), false);
  assert.equal(isWinnerVisible({ status: 'completed', winnerId }, winnerId), true);
  assert.equal(isWinnerVisible({ status: 'completed', winnerId }, 'candidate-1'), false);
  assert.equal(isWinnerVisible({ status: 'completed' }, winnerId), false);
});

test('shouldDelayCompletedReveal only guards spinning to completed transitions', () => {
  assert.equal(shouldDelayCompletedReveal({ status: 'spinning' }, { status: 'completed' }), true);
  assert.equal(shouldDelayCompletedReveal({ status: 'idle' }, { status: 'completed' }), false);
  assert.equal(shouldDelayCompletedReveal({ status: 'completed' }, { status: 'completed' }), false);
  assert.equal(shouldDelayCompletedReveal({ status: 'spinning' }, { status: 'spinning' }), false);
  assert.equal(shouldDelayCompletedReveal(undefined, { status: 'completed' }), false);
});

test('getWheelLabelFontSize steps down as candidate count grows', () => {
  assert.equal(getWheelLabelFontSize(0), '14px');
  assert.equal(getWheelLabelFontSize(4), '14px');
  assert.equal(getWheelLabelFontSize(5), '13px');
  assert.equal(getWheelLabelFontSize(8), '13px');
  assert.equal(getWheelLabelFontSize(9), '12px');
  assert.equal(getWheelLabelFontSize(12), '12px');
  assert.equal(getWheelLabelFontSize(13), '11px');
  assert.equal(getWheelLabelFontSize(20), '11px');
  assert.equal(getWheelLabelFontSize(21), '10px');
});
