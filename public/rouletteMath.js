export function normalizeDegrees(value) {
  return ((value % 360) + 360) % 360;
}

export function calculateWinnerRotation({ currentRotation = 0, targetDeg = 0, extraTurns = 5 } = {}) {
  const desiredModulo = normalizeDegrees(360 - targetDeg);
  const currentTurns = Math.floor(currentRotation / 360);
  let nextRotation = (currentTurns + extraTurns) * 360 + desiredModulo;

  while (nextRotation <= currentRotation) {
    nextRotation += 360;
  }

  return nextRotation;
}

export function isWinnerVisible(roulette, candidateId) {
  return Boolean(
    roulette?.status === 'completed'
    && roulette.winnerId
    && candidateId
    && roulette.winnerId === candidateId,
  );
}

export function shouldDelayCompletedReveal(previousRoulette, nextRoulette) {
  return previousRoulette?.status === 'spinning' && nextRoulette?.status === 'completed';
}

export function getWheelLabelFontSize(candidateCount) {
  if (candidateCount >= 21) return '10px';
  if (candidateCount >= 13) return '11px';
  if (candidateCount >= 9) return '12px';
  if (candidateCount >= 5) return '13px';
  return '14px';
}
