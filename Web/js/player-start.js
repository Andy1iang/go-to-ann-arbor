// Fresh game loads always provide a race-ready car, including for old saves
// whose last vehicle was an ordinary car, a train, or another travel mode.
export const STARTING_CAR = Object.freeze({ kind: 'supercar', hex: 0x007bff, style: 0, nos: true });

export function isStartingCar(look) {
  return look?.kind === STARTING_CAR.kind && look.hex === STARTING_CAR.hex && look.nos === true;
}

export function startingPlayerState(saved) {
  if (saved?.version !== 2) return saved;
  return {
    ...saved,
    activeMode: 'car',
    carLook: { ...STARTING_CAR },
    leftEmpty: (saved.leftEmpty || []).filter(mode => mode !== 'car'),
  };
}
