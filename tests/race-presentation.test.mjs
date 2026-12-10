import test from 'node:test';
import assert from 'node:assert/strict';
import { raceArrowAngle, raceProgressLabel, raceOverlayData } from '../Web/js/race-presentation.js';

const origin = { x: 0, y: 0, z: 0 };
const cp = (z, pathIndex) => ({ x: 0, y: 0, z, dx: 0, dz: 1, halfWidth: 5, height: 5, pathIndex });
const course = { name: 'Loop', laps: 2, path: [origin, { x: 0, z: 100 }, { x: 0, z: 200 }], checkpoints: [cp(100, 1), cp(200, 2)] };
const snapshot = (passed) => ({
  course, state: 'racing', place: 2,
  player: { id: 'player', position: origin, progress: { passed, finishedAt: null } },
  opponents: [
    { id: 'rival-1', position: { x: 10, z: 20 }, progress: { passed: 1, finishedAt: null } },
    { id: 'rival-2', position: { x: 20, z: 30 }, progress: { passed: 4, finishedAt: 20 } },
  ],
});

test('navigation arrow follows direct bearing and actual camera heading', () => {
  assert.ok(Math.abs(raceArrowAngle(origin, { x: 0, z: 100 }, 0)) < 1e-9);
  assert.ok(Math.abs(raceArrowAngle(origin, { x: 100, z: 0 }, 0) + Math.PI / 2) < 1e-9);
  assert.ok(Math.abs(raceArrowAngle(origin, { x: 100, z: 0 }, Math.PI) - Math.PI / 2) < 1e-9);
});

test('navigation remains finite when exactly at the checkpoint', () => {
  assert.ok(Number.isFinite(raceArrowAngle(origin, origin, Math.PI)));
});

test('progress labels show lap two without elapsed time', () => {
  assert.match(raceProgressLabel(course, 2), /2\s*\/\s*2/);
  assert.doesNotMatch(raceProgressLabel(course, 2), /NaN|undefined|time|seconds/i);
});

test('overlay selects the next checkpoint and wraps the preview across a lap', () => {
  const overlay = raceOverlayData(snapshot(1));
  assert.equal(overlay.next, course.checkpoints[1]);
  assert.equal(overlay.preview, course.checkpoints[0]);
  assert.equal(overlay.path, course.path);
  assert.equal(overlay.rivals.length, 1, 'finished opponents lose race markers');
});

test('last checkpoint has no preview of a nonexistent extra lap', () => {
  const overlay = raceOverlayData(snapshot(3));
  assert.equal(overlay.next, course.checkpoints[1]);
  assert.equal(overlay.preview, null);
});

test('lap two resets the completed line rather than dimming the whole circuit', () => {
  assert.equal(raceOverlayData(snapshot(2)).completedThrough, 0);
});

test('completed races and clear snapshots produce no active checkpoint', () => {
  const overlay = raceOverlayData(snapshot(4));
  assert.equal(overlay.next, null);
  assert.equal(overlay.preview, null);
  assert.equal(raceOverlayData(null), null);
});

test('a retired rival loses its map marker before the race ends', () => {
  const state = snapshot(0);
  state.opponents[0].progress.disabled = true;
  assert.deepEqual(raceOverlayData(state).rivals, []);
});
