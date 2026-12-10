import test from 'node:test';
import assert from 'node:assert/strict';
import { COURSE_DEFINITIONS, buildCourseCatalog, validateCourse, raceCheckpointDimensions, MIN_COURSE_LENGTH } from '../Web/js/race-courses.js';

function fixture() {
  const a = { id: 'a', sx: 0, sz: 0, dx: 0, dz: 1, rx: -1, rz: 0, len: 4000, lanes: [0], moves: [] };
  const b = { ...a, id: 'b', sz: 4000, moves: [] };
  a.moves.push({ to: b, out: [0] });
  const pose = s => ({ x: 0, y: 0, z: s, heading: 0, edge: a, lane: 0, s });
  return {
    laps: 1, length: 7760, playerHalfLength: 3, playerHalfWidth: 1.2,
    path: [{ x: 0, y: 0, z: 200 }, { x: 0, y: 0, z: 2000 }, { x: 0, y: 0, z: 7960 }],
    checkpoints: [
      { x: 0, y: 0, z: 2000, dx: 0, dz: 1, halfWidth: 3, height: 4, pathIndex: 1, distance: 1800 },
      { x: 0, y: 0, z: 7960, dx: 0, dz: 1, halfWidth: 3, height: 4, pathIndex: 2, distance: 7760 },
    ],
    start: pose(200), grid: [], routeEdges: [a, b], routeLanes: [0, 0],
  };
}

test('authored catalog doubles the variations and contains only point-to-point runs', () => {
  assert.ok(COURSE_DEFINITIONS.length >= 3);
  assert.equal(new Set(COURSE_DEFINITIONS.map(c => c.id)).size, COURSE_DEFINITIONS.length);
  assert.ok(COURSE_DEFINITIONS.every(c => c.variants.length >= 4));
  assert.ok(COURSE_DEFINITIONS.flatMap(c => c.variants).length >= 12);
  for (const spec of COURSE_DEFINITIONS.flatMap(c => c.variants)) {
    assert.equal(spec.laps, 1);
    assert.notDeepEqual(spec.anchors[0], spec.anchors.at(-1));
  }
});

test('a connected solo course needs only a clear player start', () => {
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

test('course validation rejects opponent grids and oversized starting footprints', () => {
  const crowded = fixture(); crowded.grid = [crowded.start];
  assert.equal(validateCourse(crowded), false);
  const longCar = fixture(); longCar.playerHalfLength = 201;
  assert.equal(validateCourse(longCar), false);
});

test('multi-lap courses and full returns to the start are rejected', () => {
  const loop = fixture(); loop.laps = 2;
  assert.equal(validateCourse(loop), false);
  const returning = fixture(); returning.path.at(-1).z = 200; returning.checkpoints.at(-1).z = 200;
  assert.equal(validateCourse(returning), false);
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

test('course builder produces extended solo routes and ends the highlighted line at the finish', () => {
  // A small directed test graph, independent of the game map and renderer.
  const edges = Array.from({ length: 12 }, (_, i) => ({ id: i, sx: 0, sz: (i - 2) * 1000, dx: 0, dz: 1, rx: -1, rz: 0, len: 1000, lanes: [0], moves: [] }));
  for (let i = 0; i < edges.length - 1; i++) edges[i].moves = [{ to: edges[i + 1], out: [0] }];
  const definitions = ['a', 'b', 'c'].map(id => ({ id, name: id, variants: [{ id: 'long', anchors: [[0, 0], [0, 8500]], laps: 1 }] }));
  const catalog = buildCourseCatalog({ edges, isRoadClear: () => true, connector: () => ({ len: 0 }), curvePoint: () => ({}) }, { definitions });
  assert.ok(catalog.length >= 3);
  for (const variant of catalog.flatMap(c => c.variants)) {
    assert.equal(variant.laps, 1);
    assert.deepEqual(variant.grid, []);
    assert.ok(variant.length >= MIN_COURSE_LENGTH);
    assert.equal(new Set(variant.routeEdges).size, variant.routeEdges.length);
    assert.deepEqual(variant.path.at(-1), { x: variant.checkpoints.at(-1).x, y: variant.checkpoints.at(-1).y, z: variant.checkpoints.at(-1).z });
    assert.equal(validateCourse(variant), true);
  }
});
