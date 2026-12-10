import test from 'node:test';
import assert from 'node:assert/strict';
import { raceNavigationTarget, raceAvoidanceTarget, stepRacePilot } from '../Web/js/race-navigation.js';
import { createProgress, advanceProgress } from '../Web/js/race-core.js';

const point = (x, z) => ({ x, y: 0, z });
const arch = (x, z, dx, dz, pathIndex) => ({ ...point(x, z), dx, dz, halfWidth: 6, height: 6, pathIndex });

function drive(course, initial, isClear = () => true, steps = 4000) {
  let state = { ...initial, y: 0, speed: initial.speed ?? 0 };
  let progress = createProgress();
  for (let i = 0; i < steps && progress.finishedAt == null; i++) {
    const target = raceNavigationTarget(course, progress.passed, state, state.speed);
    const next = stepRacePilot(state, target, 0.05, { isClear, topSpeed: 28 });
    assert.ok([next.x, next.z, next.yaw, next.speed].every(Number.isFinite));
    assert.ok(Math.hypot(next.x - state.x, next.z - state.z) <= 28 * 0.05 + 1e-6, 'movement must remain physical');
    progress = advanceProgress(course, progress, state, next, i * 0.05, 0.05);
    state = next;
  }
  return { state, progress };
}

for (const [name, dx, dz] of [['south', 0, 1], ['north', 0, -1], ['east', 1, 0], ['west', -1, 0]]) {
  test(`the rival physically crosses its first two ${name} checkpoints in order`, () => {
    const path = [0, 50, 100].map(s => point(dx * s, dz * s));
    const course = { laps: 1, path, checkpoints: [arch(dx * 50, dz * 50, dx, dz, 1), arch(dx * 100, dz * 100, dx, dz, 2)] };
    const result = drive(course, { x: 0, z: 0, yaw: Math.atan2(dx, dz) });
    assert.equal(result.progress.passed, 2);
    assert.ok(result.progress.finishedAt < 30);
  });
}

test('east-west checkpoints aim through the opening without introducing a sideways offset', () => {
  const checkpoint = arch(50, 20, 1, 0, 1);
  const course = { laps: 1, path: [point(0, 20), point(50, 20)], checkpoints: [checkpoint] };
  const target = raceNavigationTarget(course, 0, point(40, 20), 10);
  assert.ok(target.x > checkpoint.x);
  assert.equal(target.z, checkpoint.z);
});

test('a rival that overshot an uncollected arch turns back and crosses it', () => {
  const course = { laps: 1, path: [point(0, 0), point(0, 100)], checkpoints: [arch(0, 100, 0, 1, 1)] };
  const result = drive(course, { x: 15, z: 130, yaw: 0 });
  assert.equal(result.progress.passed, 1);
  assert.ok(result.progress.finishedAt < 80);
});

test('a rival follows a right-angle street around a building to its next arch', () => {
  const path = [point(0, 0), point(0, 40), point(0, 80), point(20, 80), point(40, 80), point(60, 80), point(80, 80)];
  const course = { laps: 1, path, checkpoints: [arch(0, 40, 0, 1, 1), arch(80, 80, 1, 0, 6)] };
  // A street along x=0 turns east at z=80; its inside corner is a building.
  const clear = (x, z) => Math.abs(x) <= 8 || (z >= 72 && z <= 88);
  const result = drive(course, { x: 0, z: 0, yaw: 0 }, clear);
  assert.equal(result.progress.passed, 2);
  assert.ok(result.progress.finishedAt < 120);
});

test('blocked motion cannot teleport through a static obstacle', () => {
  const state = { x: 0, y: 0, z: 0, yaw: 0, speed: 10 };
  const next = stepRacePilot(state, point(0, 100), 0.05, { isClear: () => false });
  assert.equal(next.x, state.x);
  assert.equal(next.z, state.z);
});

test('a rival steers around a stopped car instead of queuing before the first checkpoint', () => {
  const course = { laps: 1, path: [point(0, 0), point(0, 60), point(0, 120)], checkpoints: [arch(0, 60, 0, 1, 1), arch(0, 120, 0, 1, 2)] };
  const obstacle = { x: 0, y: 0, z: 25, halfWidth: 1, halfLength: 2.5, yaw: 0, speed: 0 };
  let state = { x: 0, y: 0, z: 0, yaw: 0, speed: 0 }, progress = createProgress();
  let lateral = 0;
  for (let i = 0; i < 2400 && progress.finishedAt == null; i++) {
    const target = raceNavigationTarget(course, progress.passed, state, state.speed);
    const next = stepRacePilot(state, target, 0.05, {
      topSpeed: 25, obstacles: [obstacle],
      isClear: (x, z) => Math.abs(x) <= 8 && !(Math.abs(x) < 1.9 && Math.abs(z - 25) < 4.8),
    });
    lateral = Math.max(lateral, Math.abs(next.x));
    assert.ok(!(Math.abs(next.x) < 1.9 && Math.abs(next.z - 25) < 4.8), 'rival cannot drive through the stopped car');
    progress = advanceProgress(course, progress, state, next, i * 0.05, 0.05);
    state = next;
  }
  assert.ok(lateral >= 1.9);
  assert.equal(progress.passed, 2);
  assert.ok(progress.finishedAt < 90);
});

test('avoidance follows the current approach when the next arch faces across a turn', () => {
  const target = { x: 0, z: 40, checkpoint: arch(80, 80, 1, 0, 3) };
  const avoid = raceAvoidanceTarget({ x: 0, y: 0, z: 0 }, target, [{ x: 0, z: 25, halfWidth: 1, halfLength: 2.5 }]);
  assert.ok(avoid);
  assert.ok(Math.abs(avoid.x) >= 2);
});

test('two rival pilots both progress through successive arches without sharing their goals', () => {
  const course = { laps: 1, path: [point(0, 0), point(0, 60), point(0, 120)], checkpoints: [arch(0, 60, 0, 1, 1), arch(0, 120, 0, 1, 2)] };
  let racers = [0, 12].map(z => ({ state: { x: 0, y: 0, z, yaw: 0, speed: 0 }, progress: createProgress() }));
  for (let i = 0; i < 2400 && racers.some(r => r.progress.finishedAt == null); i++) {
    const before = racers;
    racers = before.map((racer, index) => {
      if (racer.progress.finishedAt != null) return racer;
      const target = raceNavigationTarget(course, racer.progress.passed, racer.state, racer.state.speed);
      const obstacles = before.filter((_, j) => j !== index).map(r => ({ ...r.state, halfWidth: 1, halfLength: 2.2 }));
      const next = stepRacePilot(racer.state, target, 0.05, { obstacles, topSpeed: 25, isClear: x => Math.abs(x) <= 10 });
      return { state: next, progress: advanceProgress(course, racer.progress, racer.state, next, i * 0.05, 0.05) };
    });
  }
  assert.deepEqual(racers.map(r => r.progress.passed), [2, 2]);
});
