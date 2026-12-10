import test from 'node:test';
import assert from 'node:assert/strict';
import { raceArrowAngle, raceProgressLabel, raceOverlayData, formatRunTime } from '../Web/js/race-presentation.js';

const origin = { x: 0, y: 0, z: 0 };
const cp = (z, pathIndex) => ({ x: 0, y: 0, z, dx: 0, dz: 1, halfWidth: 5, height: 5, pathIndex });
const course = { name: 'Timed Run', laps: 1, path: [origin, { x: 0, z: 100 }, { x: 0, z: 200 }], checkpoints: [cp(100, 1), cp(200, 2)] };
const snapshot = passed => ({ course, state: 'racing', elapsed: 12.5, player: { id: 'player', position: origin, progress: { passed, finishedAt: null } } });

test('navigation arrow follows direct bearing and actual camera heading', () => {
  assert.ok(Math.abs(raceArrowAngle(origin, { x: 0, z: 100 }, 0)) < 1e-9);
  assert.ok(Math.abs(raceArrowAngle(origin, { x: 100, z: 0 }, 0) + Math.PI / 2) < 1e-9);
  assert.ok(Math.abs(raceArrowAngle(origin, { x: 100, z: 0 }, Math.PI) - Math.PI / 2) < 1e-9);
  assert.ok(Number.isFinite(raceArrowAngle(origin, origin, Math.PI)));
});

test('time format includes minutes, seconds and hundredths across minute boundaries', () => {
  for (const [seconds, text] of [[0, '0:00.00'], [1.25, '0:01.25'], [59.99, '0:59.99'], [60, '1:00.00'], [65.237, '1:05.23'], [600.5, '10:00.50']]) {
    assert.equal(formatRunTime(seconds), text);
  }
  for (const invalid of [NaN, Infinity, undefined, -1]) assert.equal(formatRunTime(invalid), '0:00.00');
});

test('progress label only shows the next ordered checkpoint', () => {
  assert.equal(raceProgressLabel(course, 0), 'Checkpoint 1/2');
  assert.equal(raceProgressLabel(course, 1), 'Checkpoint 2/2');
  assert.equal(raceProgressLabel(course, 2), 'Checkpoint 2/2');
});

test('solo overlay provides blue route, next arch and preview without requiring opponents', () => {
  const overlay = raceOverlayData(snapshot(0));
  assert.equal(overlay.next, course.checkpoints[0]);
  assert.equal(overlay.preview, course.checkpoints[1]);
  assert.equal(overlay.path, course.path);
  assert.equal('rivals' in overlay, false);
});

test('finish checkpoint has no preview wrapping back to the start', () => {
  const overlay = raceOverlayData(snapshot(1));
  assert.equal(overlay.next, course.checkpoints[1]);
  assert.equal(overlay.preview, null);
  assert.equal(overlay.completedThrough, 1);
});

test('completed and cleared runs produce no active checkpoint', () => {
  const overlay = raceOverlayData(snapshot(2));
  assert.equal(overlay.next, null);
  assert.equal(overlay.preview, null);
  assert.equal(raceOverlayData(null), null);
});
