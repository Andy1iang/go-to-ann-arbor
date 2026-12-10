import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
registerHooks({ resolve(specifier, context, nextResolve) {
  return nextResolve(specifier === 'three/webgpu' ? new URL('../Web/three-fork/three.webgpu.js', import.meta.url).href : specifier, context);
} });
const { createRacing } = await import('../Web/js/racing.js');

function fixture() {
  const car = { position: { x: 0, y: 0, z: 0 }, drive: { speed: 70 } };
  const calls = { resets: 0, enforcement: [], courses: [], notices: [], snapshots: [] };
  const checkpoints = [3500, 7000].map((z, i) => ({ x: 0, y: 0, z, dx: 0, dz: 1, halfWidth: 6, height: 6, pathIndex: i + 1, distance: z }));
  const edge = { sx: 0, sz: -10, dx: 0, dz: 1, rx: -1, rz: 0, len: 7500, lanes: [0], moves: [] };
  const course = { laps: 1, length: 7000, grid: [], routeEdges: [edge], routeLanes: [0], start: { x: 0, y: 0, z: 0, heading: 0, s: 10, lane: 0, edge }, path: [{ x: 0, y: 0, z: 0 }, ...checkpoints], checkpoints };
  const cm = {
    activeMode: 'car', carLook: { kind: 'supercar', nos: true },
    getActiveEntity: () => car,
    findTeleportPosition: (x, z) => ({ x, z }),
    setRaceGridLock() {}, holdRaceGrid() {},
  };
  let citation;
  // No rival methods: the solo adapter must never need or allocate NPC cars.
  const traffic = {
    network: {},
    resetPolice: () => { calls.resets++; },
    setRaceEnforcement: active => calls.enforcement.push(active),
    setRaceTrafficCourse: selected => calls.courses.push(selected),
    onCitation: callback => { citation = callback; return () => { citation = null; }; },
  };
  const racing = createRacing({
    controllerManager: cm, trafficSystem: traffic, isSplitScreen: () => false,
    buildCatalog: () => ['first', 'second', 'third'].map(id => ({ id, name: id, variants: [course] })),
    makeView: () => ({ update: snapshot => calls.snapshots.push(snapshot), clear() {}, dispose() {} }),
    teleport: start => { cm.onBeforeTeleport?.(); Object.assign(car.position, start); },
    showNotice: (...args) => calls.notices.push(args),
  });
  const step = dt => { racing.prePhysics(dt); racing.postPhysics(dt, 10000); };
  return { car, cm, calls, racing, step, citation: () => citation?.(), course };
}

test('solo startup clears police once and enables enforcement at Go', () => {
  const f = fixture();
  try {
    assert.equal(f.racing.start(), true);
    assert.equal(f.calls.resets, 1);
    assert.equal(f.calls.enforcement.at(-1), false);
    assert.match(f.calls.notices.at(-1)[0], /^Timed Run/);
    assert.ok(f.calls.courses.at(-1));
    f.step(3); f.step(0.5);
    assert.equal(f.calls.enforcement.at(-1), true);
    assert.equal(f.calls.snapshots.at(-1).elapsed, 0.5);
    assert.equal(f.calls.resets, 1);
    f.racing.cancel('left the car');
    assert.equal(f.calls.enforcement.at(-1), false);
    assert.equal(f.calls.courses.at(-1), null);
    assert.equal(f.calls.resets, 1, 'cancellation must not clear pursuit');
  } finally { f.racing.dispose(); }
});

test('citation cancels with a Run failed result in the same notice style as Finished', () => {
  const f = fixture();
  try {
    f.racing.start(); f.step(3); f.step(5);
    f.citation();
    assert.equal(f.racing.active, false);
    assert.equal(f.calls.enforcement.at(-1), false);
    assert.equal(f.calls.courses.at(-1), null);
    assert.equal(f.calls.resets, 1);
    assert.deepEqual(f.calls.notices.at(-1), ['Run failed · Citation received', 5]);
  } finally { f.racing.dispose(); }
});

test('finish shows elapsed time with no finishing place and restores ordinary traffic', () => {
  const f = fixture();
  try {
    f.racing.start(); f.step(3); f.step(10);
    f.car.position.z = 4375; f.step(1);
    f.car.position.z = 7875; f.step(1);
    assert.equal(f.racing.active, false);
    assert.deepEqual(f.calls.notices.at(-1), ['Finished · 0:11.75', 5]);
    assert.equal(f.calls.courses.at(-1), null);
    assert.equal(f.calls.resets, 1);
  } finally { f.racing.dispose(); }
});

test('restart selects a different course, resets timing and applies the new traffic corridor', () => {
  const f = fixture();
  try {
    f.racing.start(); f.step(3); f.step(10);
    const first = f.calls.courses.at(-1);
    f.racing.start();
    const second = f.calls.courses.at(-1);
    assert.notEqual(first.courseId, second.courseId);
    assert.equal(f.calls.snapshots.at(-1).elapsed, 0);
    assert.equal(f.calls.snapshots.at(-1).state, 'countdown');
    assert.equal(f.calls.resets, 2);
    assert.deepEqual(f.calls.courses.slice(-2), [null, second]);
  } finally { f.racing.dispose(); }
});

for (const [action, invoke] of [
  ['map or destination teleport', cm => cm.onBeforeTeleport()],
  ['exiting the car', cm => cm.onBeforeModeChange('person', 'car')],
  ['changing the car', cm => cm.onBeforeVehicleChange()],
]) {
  test(`${action} ends timing and restores traffic density`, () => {
    const f = fixture();
    try {
      f.racing.start(); f.step(3);
      invoke(f.cm);
      assert.equal(f.racing.active, false);
      assert.equal(f.calls.courses.at(-1), null);
    } finally { f.racing.dispose(); }
  });
}

test('disposal clears the corridor and detaches cancellation hooks', () => {
  const f = fixture(); f.racing.start(); f.racing.dispose();
  assert.equal(f.calls.courses.at(-1), null);
  assert.equal(f.racing.active, false);
  assert.equal(f.cm.onBeforeTeleport, undefined);
  assert.equal(f.racing.start(), false);
});
