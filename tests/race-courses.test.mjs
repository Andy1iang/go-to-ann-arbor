import test from 'node:test';
import assert from 'node:assert/strict';
import { COURSE_DEFINITIONS, buildCourseCatalog, validateCourse, raceCheckpointDimensions } from '../Web/js/race-courses.js';

function fixture() {
  const a = { id: 'a', sx: 0, sz: 0, dx: 0, dz: 1, rx: -1, rz: 0, len: 200, lanes: [0], moves: [] };
  const b = { ...a, id: 'b', sz: 200, moves: [] };
  a.moves.push({ to: b, out: [0] });
  const pose = s => ({ x: 0, y: 0, z: s, heading: 0, edge: a, lane: 0, s });
  return {
    laps: 1, length: 388, playerHalfLength: 3, playerHalfWidth: 1.2,
    path: [{ x: 0, y: 0, z: 10 }, { x: 0, y: 0, z: 100 }, { x: 0, y: 0, z: 398 }],
    checkpoints: [
      { x: 0, y: 0, z: 100, dx: 0, dz: 1, halfWidth: 3, height: 4, pathIndex: 1, distance: 90 },
      { x: 0, y: 0, z: 398, dx: 0, dz: 1, halfWidth: 3, height: 4, pathIndex: 2, distance: 388 },
    ],
    start: pose(10), grid: [pose(25), pose(40)], routeEdges: [a, b], routeLanes: [0, 0],
  };
}

test('authored catalog contains multiple bases, deviations, and a two-lap circuit', () => {
  assert.ok(COURSE_DEFINITIONS.length >= 3);
  assert.equal(new Set(COURSE_DEFINITIONS.map(c => c.id)).size, COURSE_DEFINITIONS.length);
  assert.ok(COURSE_DEFINITIONS.every(c => c.variants.length >= 2));
  assert.ok(COURSE_DEFINITIONS.some(c => c.variants.some(v => v.laps === 2)));
});

test('a connected directed course with a spaced grid validates', () => {
  assert.equal(validateCourse(fixture()), true);
});

test('course validation rejects a closed road and an impossible lane transition', () => {
  const closed = fixture(); closed.routeEdges[1].closed = true;
  assert.equal(validateCourse(closed), false);
  const illegal = fixture(); illegal.routeEdges[0].moves[0].out[0] = -1;
  assert.equal(validateCourse(illegal), false);
});

test('course validation rejects a checkpoint on a disconnected street or out of order', () => {
  const distant = fixture(); distant.checkpoints[0].x = 200;
  assert.equal(validateCourse(distant), false);
  const reversed = fixture(); reversed.checkpoints.reverse();
  assert.equal(validateCourse(reversed), false);
});

test('course validation rejects overlapping grid cars and oversized player footprints', () => {
  const overlapping = fixture(); overlapping.grid[0].s = 12; overlapping.grid[0].z = 12;
  assert.equal(validateCourse(overlapping), false);
  const longCar = fixture(); longCar.playerHalfLength = 9;
  assert.equal(validateCourse(longCar), false);
});

test('a two-lap course must reconnect to its starting edge and lane', () => {
  const open = fixture(); open.laps = 2;
  assert.equal(validateCourse(open), false);
});

test('incomplete geometry and unavailable graphs fail without throwing', () => {
  assert.equal(validateCourse(null), false);
  const malformed = fixture(); malformed.path[1].y = NaN;
  assert.equal(validateCourse(malformed), false);
  assert.deepEqual(buildCourseCatalog(null), []);
  assert.deepEqual(buildCourseCatalog({ edges: [] }), []);
});

test('checkpoint domes are large semicircles and scale to wider roads', () => {
  const ordinary = raceCheckpointDimensions({ half: 3 });
  assert.equal(ordinary.halfWidth, 6);
  assert.equal(ordinary.height, 6);
  const wide = raceCheckpointDimensions({ half: 9 });
  assert.equal(wide.halfWidth, 9);
  assert.equal(wide.height, 9);
});
