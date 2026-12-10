import test from 'node:test';
import assert from 'node:assert/strict';
import { selectCourse, checkpointCrossing, createProgress, advanceProgress, getCheckpoint, rankRacers } from '../Web/js/race-core.js';

const point = (z, x = 0, y = 0) => ({ x, y, z });
const arch = (z, extra = {}) => ({ x: 0, y: 0, z, dx: 0, dz: 1, halfWidth: 5, height: 5, ...extra });
const course = (laps = 1) => ({
  courseId: 'test', name: 'Test', laps,
  path: [point(0), point(100), point(200)],
  checkpoints: [arch(100, { pathIndex: 1, distance: 100 }), arch(200, { pathIndex: 2, distance: 200 })],
  length: 200,
});

test('restart excludes every variation of the last base course', () => {
  const catalog = [
    { id: 'old', name: 'Old', variants: [{ variantId: 'a' }, { variantId: 'b' }] },
    { id: 'new', name: 'New', variants: [{ variantId: 'c' }, { variantId: 'd' }] },
  ];
  for (const random of [() => 0, () => 0.99]) {
    assert.equal(selectCourse(catalog, 'old', random).courseId, 'new');
  }
  assert.equal(selectCourse(catalog.slice(0, 1), 'old', () => 0), null);
});

test('course selection rejects unavailable variations without changing the catalog', () => {
  const catalog = [{ id: 'a', name: 'A', variants: [{ variantId: 'closed' }, { variantId: 'open' }] }];
  const before = structuredClone(catalog);
  assert.equal(selectCourse(catalog, null, () => 0, (v) => v.variantId === 'open').variantId, 'open');
  assert.equal(selectCourse(catalog, null, () => 0, () => false), null);
  assert.deepEqual(catalog, before);
});

test('an arch counts fast crossings in either direction with an interpolated fraction', () => {
  assert.equal(checkpointCrossing(point(0), point(200), arch(100)), 0.5);
  assert.equal(checkpointCrossing(point(200), point(0), arch(100)), 0.5);
});

test('being near an arch, standing on its plane, and missing sideways do not count', () => {
  assert.equal(checkpointCrossing(point(90), point(99), arch(100)), null);
  assert.equal(checkpointCrossing(point(100), point(100), arch(100)), null);
  assert.equal(checkpointCrossing(point(90, 20), point(110, 20), arch(100)), null);
});

test('arch detection rejects a car on the road below or well above the opening', () => {
  assert.equal(checkpointCrossing(point(90, 0, 0), point(110, 0, 0), arch(100, { y: 12 })), null);
  assert.equal(checkpointCrossing(point(90, 0, 20), point(110, 0, 20), arch(100)), null);
  assert.equal(checkpointCrossing(point(90, 0, 12), point(110, 0, 12), arch(100, { y: 12 })), 0.5);
});

test('a later checkpoint cannot replace the required one', () => {
  const c = course();
  const original = createProgress();
  const next = advanceProgress(c, original, point(190), point(210), 0, 1);
  assert.equal(next.passed, 0);
  assert.equal(original.passed, 0);
  assert.equal(next.finishedAt, null);
});

test('the required checkpoint can be recovered from the reverse direction', () => {
  const next = advanceProgress(course(), createProgress(), point(120), point(80), 10, 1);
  assert.equal(next.passed, 1);
  assert.equal(next.finishedAt, null);
});

test('multiple arches in a fast step advance only in movement order', () => {
  const c = course();
  const next = advanceProgress(c, createProgress(), point(0), point(250), 10, 0.5);
  assert.equal(next.passed, 2);
  assert.ok(Math.abs(next.finishedAt - 10.4) < 1e-9);
  const reverse = advanceProgress(c, createProgress(), point(250), point(0), 10, 0.5);
  assert.equal(reverse.passed, 1, 'must not retroactively count checkpoint 2 crossed before checkpoint 1');
});

test('two-lap progress neither finishes early nor reuses one crossing for both laps', () => {
  const c = course(2);
  let p = advanceProgress(c, createProgress(), point(0), point(250), 0, 1);
  assert.equal(p.passed, 2);
  assert.equal(p.finishedAt, null);
  assert.equal(getCheckpoint(c, p.passed), c.checkpoints[0]);
  p = advanceProgress(c, p, point(250), point(0), 1, 1);
  assert.equal(p.passed, 3);
  assert.equal(p.finishedAt, null);
  p = advanceProgress(c, p, point(0), point(250), 2, 1);
  assert.equal(p.passed, 4);
  assert.ok(Number.isFinite(p.finishedAt));
  assert.equal(getCheckpoint(c, p.passed), null);
});

test('standings prioritize checkpoints over proximity to the finish', () => {
  const c = course();
  const racers = [
    { id: 'shortcut', progress: { passed: 0, finishedAt: null }, position: point(199) },
    { id: 'leader', progress: { passed: 1, finishedAt: null }, position: point(110) },
  ];
  assert.equal(rankRacers(c, racers)[0].id, 'leader');
  assert.equal(racers[0].id, 'shortcut', 'ranking must not reorder its input array');
});

test('standings use course progress between the same required checkpoints', () => {
  const racers = [
    { id: 'behind', progress: { passed: 1, finishedAt: null }, position: point(120) },
    { id: 'ahead', progress: { passed: 1, finishedAt: null }, position: point(180) },
  ];
  assert.equal(rankRacers(course(), racers)[0].id, 'ahead');
});

test('substep finishing time determines place before stable identity', () => {
  const racers = [
    { id: 'a', progress: { passed: 2, finishedAt: 15.03 }, position: point(201) },
    { id: 'z', progress: { passed: 2, finishedAt: 15.01 }, position: point(201) },
    { id: 'unfinished', progress: { passed: 1, finishedAt: null }, position: point(199) },
  ];
  assert.deepEqual(rankRacers(course(), racers).map((r) => r.id), ['z', 'a', 'unfinished']);
});

test('a disabled rival ranks behind a racer still competing', () => {
  const racers = [
    { id: 'wreck', progress: { passed: 1, finishedAt: null, disabled: true }, position: point(199) },
    { id: 'player', progress: { passed: 0, finishedAt: null }, position: point(90) },
  ];
  assert.equal(rankRacers(course(), racers)[0].id, 'player');
});
