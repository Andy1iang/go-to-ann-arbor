import test from 'node:test';
import assert from 'node:assert/strict';
import { createRaceTrafficProfile, shouldSuppressRaceTraffic } from '../Web/js/race-traffic.js';

const path = [{ x: 0, y: 0, z: 0 }, { x: 0, y: 10, z: 100 }, { x: 100, y: 10, z: 100 }];
const profile = createRaceTrafficProfile({ path });
const car = (rank = 1) => ({ rank, x: 0, y: 5, z: 50 });

test('route thinning keeps one quarter of ordinary cars with stable decisions', () => {
  const fleet = Array.from({ length: 80 }, (_, i) => car(i));
  assert.equal(fleet.filter(v => shouldSuppressRaceTraffic(profile, v)).length, 60);
  for (const v of fleet) {
    const expected = shouldSuppressRaceTraffic(profile, v);
    for (let i = 0; i < 4; i++) assert.equal(shouldSuppressRaceTraffic(profile, v), expected);
  }
});

test('corridor follows bends and negative spatial cells while leaving distant traffic alone', () => {
  assert.equal(shouldSuppressRaceTraffic(profile, car(), { x: 30, y: 5, z: 50 }), true);
  assert.equal(shouldSuppressRaceTraffic(profile, car(), { x: 70, y: 10, z: 120 }), true);
  assert.equal(shouldSuppressRaceTraffic(profile, car(), { x: -30, y: 0, z: -10 }), true);
  assert.equal(shouldSuppressRaceTraffic(profile, car(), { x: 100, y: 0, z: 0 }), false);
});

test('route height is interpolated so traffic on another deck is retained', () => {
  assert.equal(shouldSuppressRaceTraffic(profile, car(), { x: 0, y: 5, z: 50 }), true);
  assert.equal(shouldSuppressRaceTraffic(profile, car(), { x: 0, y: -5, z: 50 }), false);
  assert.equal(shouldSuppressRaceTraffic(profile, { rank: 1, x: 0, z: 50 }), false);
});

test('police, pursuits, emergency services and transportation systems are never thinned', () => {
  for (const key of ['isPolice', 'cruiser', 'chase', 'trap', 'reserve', 'ambulance', 'bus', 'moto', 'curb', 'onTrail', 'ride', 'held', 'trailer']) {
    assert.equal(shouldSuppressRaceTraffic(profile, { ...car(), [key]: true }), false, key);
  }
});

test('ordinary freeway traffic also respects the course corridor', () => {
  assert.equal(shouldSuppressRaceTraffic(profile, { ...car(), freewayCar: true, fwRank: 1 }), true);
  assert.equal(shouldSuppressRaceTraffic(profile, { ...car(), freewayCar: true, fwRank: 0 }), false);
});

test('clearing the course restores all traffic without altering the normal hourly share', () => {
  assert.equal(createRaceTrafficProfile(null), null);
  assert.equal(createRaceTrafficProfile({ path: [] }), null);
  assert.equal(shouldSuppressRaceTraffic(null, car()), false);
});
