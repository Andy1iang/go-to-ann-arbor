import test from 'node:test';
import assert from 'node:assert/strict';
import { createRaceSession, isRaceCar, isRaceShortcut } from '../Web/js/race-session.js';

function fixture() {
  const vehicle = { position: { x: 0, y: 0, z: 0 } };
  const opponents = [{ x: 0, _gy: 0, z: 10 }, { x: 0, _gy: 0, z: 20 }];
  const course = {
    courseId: 'short', laps: 1, path: [{ x: 0, z: 0 }, { x: 0, z: 100 }],
    checkpoints: [{ x: 0, y: 0, z: 100, dx: 0, dz: 1, halfWidth: 5, height: 5, pathIndex: 1 }],
  };
  const events = [], vehicleKey = {};
  const context = { mode: 'car', vehicle, vehicleKey, splitScreen: false };
  const session = createRaceSession({
    lockPlayer: (v, locked) => events.push(['playerLock', locked]),
    lockOpponents: (cars, locked) => events.push(['botLock', locked]),
    releaseOpponents: (cars) => events.push(['release', [...cars]]),
    onEnd: (result) => events.push(['end', result]),
  });
  const start = () => session.begin({ course, vehicle, vehicleKey, opponents });
  return { vehicle, opponents, course, events, context, session, start };
}

test('only the Ctrl+R chord starts races; plain R remains available to the radio', () => {
  assert.equal(isRaceShortcut({ code: 'KeyR', ctrlKey: true }), true);
  assert.equal(isRaceShortcut({ code: 'KeyR' }), false);
  assert.equal(isRaceShortcut({ code: 'KeyR', ctrlKey: true, metaKey: true }), false);
  assert.equal(isRaceShortcut({ code: 'KeyR', ctrlKey: true, shiftKey: true }), false);
});

test('car eligibility distinguishes bikes and trains sharing the controller mode', () => {
  assert.equal(isRaceCar('car', {}), true);
  assert.equal(isRaceCar('car', { bike: {} }), false);
  assert.equal(isRaceCar('car', { train: {} }), false);
  assert.equal(isRaceCar('person', {}), false);
  assert.equal(isRaceCar('car', null), false);
});

test('all cars remain locked for the countdown and release together on Go', () => {
  const f = fixture();
  assert.equal(f.start(), true);
  assert.equal(f.session.state, 'countdown');
  f.session.prePhysics(2.9, f.context);
  assert.equal(f.session.state, 'countdown');
  assert.equal(f.events.some(e => e[0] === 'playerLock' && e[1] === false), false);
  f.session.prePhysics(0.1, f.context);
  assert.equal(f.session.state, 'racing');
  assert.deepEqual(f.events.slice(-2), [['playerLock', false], ['botLock', false]]);
});

test('crossings during the countdown cannot award race progress', () => {
  const f = fixture(); f.start();
  f.vehicle.position.z = 110;
  f.session.postPhysics(0.1, 0, f.context);
  assert.equal(f.session.snapshot().player.progress.passed, 0);
});

for (const reason of ['teleported', 'citation received', 'left the car', 'changed transportation', 'reset']) {
  test(`cancelling for ${reason} releases roles and locks exactly once`, () => {
    const f = fixture(); f.start();
    assert.equal(f.session.cancel(reason), true);
    assert.equal(f.session.cancel(reason), false);
    assert.equal(f.session.snapshot(), null);
    assert.deepEqual(f.events.filter(e => e[0] === 'release'), [['release', f.opponents]]);
    assert.equal(f.events.filter(e => e[0] === 'end').length, 1);
    assert.equal(f.events.findLast(e => e[0] === 'playerLock')[1], false);
    assert.equal(f.vehicle.position.z, 0, 'cleanup must not teleport the player');
  });
}

test('same-mode vehicle replacement cancels, even if the entity object is reused', () => {
  const f = fixture(); f.start();
  f.session.prePhysics(0.1, { ...f.context, vehicleKey: {} });
  assert.equal(f.session.active, false);
  assert.equal(f.events.findLast(e => e[0] === 'end')[1].reason, 'changed transportation');
});

test('opening the map does not pause the race, but starting split screen cancels it', () => {
  const f = fixture(); f.start();
  f.session.prePhysics(3, { ...f.context, mapOpen: true });
  assert.equal(f.session.state, 'racing');
  f.session.prePhysics(0.1, { ...f.context, splitScreen: true });
  assert.equal(f.session.active, false);
});

test('invalid preparations leave an existing race and its resources untouched', () => {
  const f = fixture(); f.start();
  const eventCount = f.events.length;
  assert.equal(f.session.begin({ course: f.course, vehicle: f.vehicle, opponents: [f.opponents[0]] }), false);
  assert.equal(f.session.state, 'countdown');
  assert.equal(f.events.length, eventCount);
});

test('restarting releases previous racers and starts a fresh countdown', () => {
  const f = fixture(); f.start();
  f.session.prePhysics(3, f.context);
  const nextOpponents = [{ x: 0, z: 10 }, { x: 0, z: 20 }];
  f.session.begin({ course: { ...f.course, courseId: 'new' }, vehicle: f.vehicle, vehicleKey: f.context.vehicleKey, opponents: nextOpponents });
  assert.equal(f.session.lastCourseId, 'new');
  assert.equal(f.session.state, 'countdown');
  assert.deepEqual(f.events.filter(e => e[0] === 'release'), [['release', f.opponents]]);
});

test('a restart preserves newly assigned roles on reused opponent car objects', () => {
  const f = fixture(); f.start();
  f.session.begin({ course: { ...f.course, courseId: 'new' }, vehicle: f.vehicle, vehicleKey: f.context.vehicleKey, opponents: f.opponents });
  assert.deepEqual(f.events.filter(e => e[0] === 'release'), [], 'old cleanup must not strip new roles from reused cars');
  assert.equal(f.session.state, 'countdown');
  f.session.cancel('reset');
  assert.deepEqual(f.events.filter(e => e[0] === 'release'), [['release', f.opponents]]);
});

test('finishing resolves all racers in the frame before reporting the player place', () => {
  const f = fixture(); f.start(); f.session.prePhysics(3, f.context);
  f.vehicle.position.z = 110; // 100/110 = 0.909 of the step
  f.opponents[0].z = 120; // 90/110 = 0.818, ahead of player
  f.opponents[1].z = 101; // 80/81 = 0.988, behind player
  f.session.postPhysics(0.05, 3, f.context);
  const result = f.events.findLast(e => e[0] === 'end')[1];
  assert.equal(result.reason, 'finished');
  assert.equal(result.place, 2);
  assert.equal(f.session.active, false);
  assert.equal(f.vehicle.position.z, 110);
});

test('a finished rival is released once while its finishing place remains recorded', () => {
  const f = fixture(); f.start(); f.session.prePhysics(3, f.context);
  f.opponents[0].z = 110;
  f.session.postPhysics(0.05, 3, f.context);
  assert.deepEqual(f.events.filter(e => e[0] === 'release'), [['release', [f.opponents[0]]]]);
  f.opponents[0].z = 0; // ordinary traffic may leave the course
  f.vehicle.position.z = 110;
  f.session.postPhysics(0.05, 3.05, f.context);
  assert.equal(f.events.findLast(e => e[0] === 'end')[1].place, 2);
  assert.deepEqual(f.events.filter(e => e[0] === 'release'), [['release', [f.opponents[0]]], ['release', [f.opponents[1]]]]);
});

test('a citation arriving before progress evaluation wins over a same-step finish', () => {
  const f = fixture(); f.start(); f.session.prePhysics(3, f.context);
  f.vehicle.position.z = 110;
  f.session.cancel('citation received');
  f.session.postPhysics(0.05, 3, f.context);
  assert.equal(f.events.findLast(e => e[0] === 'end')[1].place, null);
});

test('a wrecked rival retires once and cannot keep advancing as a ghost car', () => {
  const f = fixture(); f.start(); f.session.prePhysics(3, f.context);
  f.opponents[0].edge = null;
  f.session.postPhysics(0.05, 3, f.context);
  assert.equal(f.session.snapshot().opponents[0].progress.disabled, true);
  assert.deepEqual(f.events.filter(e => e[0] === 'release'), [['release', [f.opponents[0]]]]);
  f.opponents[0].z = 110;
  f.session.postPhysics(0.05, 3.05, f.context);
  assert.equal(f.session.snapshot().opponents[0].progress.finishedAt, null);
  f.session.cancel('reset');
  assert.deepEqual(f.events.filter(e => e[0] === 'release'), [['release', [f.opponents[0]]], ['release', [f.opponents[1]]]]);
});
