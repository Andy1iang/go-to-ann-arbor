import test from 'node:test';
import assert from 'node:assert/strict';
import { STARTING_CAR, isStartingCar, startingPlayerState } from '../Web/js/player-start.js';

test('the starting supercar has guaranteed nitrous rather than a random bottle', () => {
  assert.equal(STARTING_CAR.kind, 'supercar');
  assert.equal(STARTING_CAR.nos, true);
  assert.equal(isStartingCar({ ...STARTING_CAR }), true);
  assert.equal(isStartingCar({ ...STARTING_CAR, nos: false }), false);
});

test('loading an old save starts in the NOS race car instead of restoring its last NPC car', () => {
  const saved = { version: 2, activeMode: 'car', carLook: { kind: 'van', hex: 0xffffff, nos: false }, leftEmpty: [] };
  const next = startingPlayerState(saved);
  assert.equal(next.activeMode, 'car');
  assert.deepEqual(next.carLook, STARTING_CAR);
  assert.equal(saved.carLook.kind, 'van', 'the original saved record is not mutated');
});

test('loading from another travel mode selects the car and retains the saved world positions', () => {
  const entities = { car: { x: 10, y: 2, z: 20 }, person: { x: 30, y: 2, z: 40 } };
  const saved = { version: 2, activeMode: 'person', entities, leftEmpty: ['car', 'helicopter'], boat: 'kayak' };
  const next = startingPlayerState(saved);
  assert.equal(next.activeMode, 'car');
  assert.equal(next.entities, entities);
  assert.deepEqual(next.leftEmpty, ['helicopter']);
  assert.deepEqual(saved.leftEmpty, ['car', 'helicopter']);
  assert.equal(next.boat, 'kayak');
});

test('missing and legacy saves still use the game first-load initialization', () => {
  assert.equal(startingPlayerState(null), null);
  const legacy = { version: 1 };
  assert.equal(startingPlayerState(legacy), legacy);
});

test('each load gets independent car appearance data', () => {
  const saved = { version: 2 };
  const a = startingPlayerState(saved), b = startingPlayerState(saved);
  a.carLook.nos = false;
  assert.equal(b.carLook.nos, true);
  assert.equal(STARTING_CAR.nos, true);
});
