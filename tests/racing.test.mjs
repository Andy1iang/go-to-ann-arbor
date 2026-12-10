import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
registerHooks({ resolve(specifier, context, nextResolve) {
  return nextResolve(specifier === 'three/webgpu' ? new URL('../Web/three-fork/three.webgpu.js', import.meta.url).href : specifier, context);
} });
const { createRacing } = await import('../Web/js/racing.js');

function fixture() {
  const car = { position: { x: 0, y: 0, z: 0 }, drive: { speed: 70 } };
  const opponents = [10, 20].map(z => ({ x: 0, y: 0, z, race: {} }));
  const calls = { resets: 0, enforcement: [], targets: [], released: [] };
  const checkpoints = [100, 200].map((z, i) => ({ x: 0, y: 0, z, dx: 0, dz: 1, halfWidth: 6, height: 6, pathIndex: i + 1 }));
  const course = { laps: 1, start: { x: 0, y: 0, z: 0, heading: 0 }, path: [{ x: 0, y: 0, z: 0 }, ...checkpoints], checkpoints };
  const cm = {
    activeMode: 'car', carLook: { kind: 'sports', nos: true },
    getActiveEntity: () => car,
    findTeleportPosition: (x, z) => ({ x, z }),
    setRaceGridLock() {}, holdRaceGrid() {},
  };
  let citation;
  const traffic = {
    network: {},
    planRaceOpponents: () => ({}),
    startRaceOpponents: () => opponents,
    setRaceCountdown() {},
    releaseRaceOpponents: cars => calls.released.push(cars),
    resetPolice: () => { calls.resets++; },
    setRaceEnforcement: active => calls.enforcement.push(active),
    updateRaceTargets: (cars, targets) => calls.targets.push({ cars, targets }),
    onCitation: callback => { citation = callback; return () => { citation = null; }; },
  };
  const racing = createRacing({
    controllerManager: cm, trafficSystem: traffic, isSplitScreen: () => false,
    buildCatalog: () => [{ id: 'test', name: 'Test', variants: [course] }],
    makeView: () => ({ update() {}, clear() {}, dispose() {} }),
    teleport: start => { cm.onBeforeTeleport?.(); Object.assign(car.position, start); },
    showNotice() {},
  });
  return { car, opponents, calls, racing, citation: () => citation?.(), course };
}

test('race startup clears police once and re-enables reporting on Go', () => {
  const f = fixture();
  try {
    assert.equal(f.racing.start(), true);
    assert.equal(f.calls.resets, 1);
    assert.equal(f.calls.enforcement.at(-1), false);
    f.racing.prePhysics(3);
    assert.equal(f.calls.enforcement.at(-1), true);
    for (let i = 0; i < 10; i++) f.racing.prePhysics(0.05);
    assert.equal(f.calls.resets, 1, 'race updates must not keep clearing wanted stars');
    f.racing.cancel('left the car');
    assert.equal(f.calls.enforcement.at(-1), false);
    assert.equal(f.calls.resets, 1, 'cancelling must not clear an active pursuit');
  } finally { f.racing.dispose(); }
});

test('each rival is assigned its own next checkpoint and changes target only after crossing', () => {
  const f = fixture();
  try {
    f.racing.start(); f.racing.prePhysics(3);
    let targets = f.calls.targets.at(-1).targets;
    assert.equal(targets[0].checkpoint, f.course.checkpoints[0]);
    assert.equal(targets[1].checkpoint, f.course.checkpoints[0]);
    f.opponents[0].z = 110;
    f.racing.postPhysics(0.05, 3);
    f.racing.prePhysics(0.05);
    targets = f.calls.targets.at(-1).targets;
    assert.equal(targets[0].passed, 1);
    assert.equal(targets[0].checkpoint, f.course.checkpoints[1]);
    assert.equal(targets[1].passed, 0);
    assert.equal(targets[1].checkpoint, f.course.checkpoints[0]);
  } finally { f.racing.dispose(); }
});

test('police citation still ends an active race', () => {
  const f = fixture();
  try {
    f.racing.start(); f.racing.prePhysics(3);
    f.citation();
    assert.equal(f.racing.active, false);
    assert.equal(f.calls.enforcement.at(-1), false);
    assert.equal(f.calls.resets, 1);
    assert.equal(f.calls.released.length, 1);
  } finally { f.racing.dispose(); }
});
