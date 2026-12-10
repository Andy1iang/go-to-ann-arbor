import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

// Resolve the game's import-map entry to its bundled THREE implementation.
// No renderer, browser, WebGPU device, or running game is needed for these units.
registerHooks({ resolve(specifier, context, nextResolve) {
  return nextResolve(specifier === 'three/webgpu' ? new URL('../Web/three-fork/three.webgpu.js', import.meta.url).href : specifier, context);
} });
const THREE = await import('../Web/three-fork/three.webgpu.js');
const { createRaceView } = await import('../Web/js/race-view.js');

test('checkpoint transforms reach their world position when scene updates are frozen', () => {
  const previousDocument = globalThis.document;
  globalThis.document = { getElementById: () => null, querySelector: () => null };
  const scene = new THREE.Scene();
  scene.matrixWorldAutoUpdate = false;
  const view = createRaceView({ scene, cameraSystem: {}, mapSystem: { setRaceOverlay() {} } });
  try {
    const checkpoint = { x: 500, y: 20, z: 900, dx: 1, dz: 0, halfWidth: 6, height: 6, pathIndex: 1 };
    const course = { laps: 1, path: [{ x: 400, y: 20, z: 900 }, checkpoint], checkpoints: [checkpoint] };
    view.update({ course, player: { position: course.path[0], progress: { passed: 0 } }, state: 'racing', elapsed: 0 });
    const arch = scene.children.find(object => object.visible);
    const worldPosition = new THREE.Vector3().setFromMatrixPosition(arch.matrixWorld);
    assert.equal(worldPosition.x, checkpoint.x);
    assert.equal(worldPosition.z, checkpoint.z);
    assert.ok(worldPosition.y > checkpoint.y, 'the dome must sit above the road surface');
  } finally {
    view.dispose();
    globalThis.document = previousDocument;
  }
  assert.equal(scene.children.length, 0, 'checkpoint meshes must be removed on disposal');
});

test('solo run renders only checkpoint domes and writes the stopwatch HUD', () => {
  const previousDocument = globalThis.document;
  const nodes = Object.fromEntries(['race-hud', 'race-arrow', 'race-progress', 'race-countdown'].map(id => [id, { textContent: '', classList: { add() {}, remove() {} }, style: {} }]));
  globalThis.document = { getElementById: id => nodes[id], querySelector: () => null };
  const scene = new THREE.Scene();
  const view = createRaceView({ scene, cameraSystem: {}, mapSystem: { setRaceOverlay() {} } });
  try {
    const cp = { x: 0, y: 0, z: 100, dx: 0, dz: 1, halfWidth: 6, height: 6 };
    view.update({ course: { name: 'Airstrip to River', laps: 1, path: [cp], checkpoints: [cp] }, player: { position: cp, progress: { passed: 0 } }, state: 'racing', elapsed: 65.237 });
    assert.match(nodes['race-progress'].textContent, /Timed Run.*Airstrip to River.*1:05.23.*Checkpoint 1\/1.*0 m/);
    assert.equal(scene.children.length, 2, 'only the active arch and preview are allocated');
    assert.equal(scene.getObjectByName('RaceRivalMarker1'), undefined);
    view.clear();
    assert.equal(scene.children.some(child => child.visible), false);
  } finally {
    view.dispose();
    globalThis.document = previousDocument;
  }
  assert.equal(scene.children.length, 0);
});
