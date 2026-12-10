import test from 'node:test';
import assert from 'node:assert/strict';
import { createRaceSession, isRaceCar, isRaceShortcut } from '../Web/js/race-session.js';

function fixture() {
  const vehicle = { position: { x: 0, y: 0, z: 0 } };
  const course = {
    courseId: 'short', laps: 1, path: [{ x: 0, z: 0 }, { x: 0, z: 100 }],
    checkpoints: [{ x: 0, y: 0, z: 100, dx: 0, dz: 1, halfWidth: 5, height: 5, pathIndex: 1 }],
  };
  const events = [], vehicleKey = {};
  const context = { mode: 'car', vehicle, vehicleKey, splitScreen: false };
  const session = createRaceSession({
    lockPlayer: (v, locked) => events.push(['playerLock', locked]),
    onEnd: result => events.push(['end', result]),
  });
  const start = () => session.begin({ course, vehicle, vehicleKey });
  const step = (dt, contextOverride = context) => {
    session.prePhysics(dt, contextOverride);
    session.postPhysics(dt, 9999, contextOverride);
  };
  return { vehicle, course, events, context, session, start, step };
}

test('only Ctrl+R starts a timed run; plain R remains available to the radio', () => {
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

test('solo startup locks the player through countdown with no opponents or standings', () => {
  const f = fixture();
  assert.equal(f.start(), true);
  f.step(2.9);
  assert.equal(f.session.state, 'countdown');
  assert.equal(f.session.snapshot().elapsed, 0);
  assert.deepEqual(f.events, [['playerLock', true]]);
  f.step(0.1);
  assert.equal(f.session.state, 'racing');
  assert.deepEqual(f.events.at(-1), ['playerLock', false]);
  assert.equal(f.session.snapshot().elapsed, 0);
  assert.equal('opponents' in f.session.snapshot(), false);
  assert.equal('place' in f.session.snapshot(), false);
});

test('stopwatch counts simulation time after Go, excluding all countdown time', () => {
  const f = fixture(); f.start();
  f.step(2.75); f.step(0.5);
  assert.equal(f.session.snapshot().elapsed, 0.25);
  f.step(1.25);
  assert.equal(f.session.snapshot().elapsed, 1.5);
});

test('crossings during countdown award neither progress nor elapsed time', () => {
  const f = fixture(); f.start();
  f.vehicle.position.z = 110;
  f.step(0.1);
  assert.equal(f.session.snapshot().player.progress.passed, 0);
  assert.equal(f.session.snapshot().elapsed, 0);
});

for (const reason of ['teleported', 'citation received', 'left the car', 'changed transportation', 'reset']) {
  test(`cancelling for ${reason} releases the player and ends timing exactly once`, () => {
    const f = fixture(); f.start(); f.step(3); f.step(1);
    assert.equal(f.session.cancel(reason), true);
    assert.equal(f.session.cancel(reason), false);
    assert.equal(f.session.snapshot(), null);
    assert.equal(f.events.filter(e => e[0] === 'end').length, 1);
    assert.equal(f.events.at(-1)[1].elapsed, 1);
    assert.equal(f.events.findLast(e => e[0] === 'playerLock')[1], false);
    assert.equal(f.vehicle.position.z, 0);
    f.step(1);
    assert.equal(f.session.active, false);
  });
}

test('same-mode vehicle replacement cancels even when the entity object is reused', () => {
  const f = fixture(); f.start();
  f.step(0.1, { ...f.context, vehicleKey: {} });
  assert.equal(f.session.active, false);
  assert.equal(f.events.at(-1)[1].reason, 'changed transportation');
});

test('map opening continues the stopwatch and split screen cancels the run', () => {
  const f = fixture(); f.start();
  f.step(3, { ...f.context, mapOpen: true });
  f.step(1, { ...f.context, mapOpen: true });
  assert.equal(f.session.snapshot().elapsed, 1);
  f.step(0.1, { ...f.context, splitScreen: true });
  assert.equal(f.session.active, false);
});

test('invalid preparations and multi-lap courses leave an active run untouched', () => {
  const f = fixture(); f.start();
  const eventCount = f.events.length;
  assert.equal(f.session.begin({ course: { ...f.course, checkpoints: [] }, vehicle: f.vehicle }), false);
  assert.equal(f.session.begin({ course: { ...f.course, laps: 2 }, vehicle: f.vehicle }), false);
  assert.equal(f.session.state, 'countdown');
  assert.equal(f.events.length, eventCount);
});

test('restart resets the stopwatch and starts a new countdown', () => {
  const f = fixture(); f.start(); f.step(3); f.step(12);
  f.session.begin({ course: { ...f.course, courseId: 'new' }, vehicle: f.vehicle, vehicleKey: f.context.vehicleKey });
  assert.equal(f.session.lastCourseId, 'new');
  assert.equal(f.session.state, 'countdown');
  assert.equal(f.session.snapshot().elapsed, 0);
  assert.deepEqual(f.events.filter(e => e[0] === 'end').map(e => e[1]), [{ reason: 'restarted', silent: true, elapsed: 12 }]);
});

test('finish time uses the fractional checkpoint crossing and excludes world-clock time', () => {
  const f = fixture(); f.start(); f.step(3); f.step(10);
  f.vehicle.position.z = 125;
  f.step(1);
  const result = f.events.at(-1)[1];
  assert.equal(result.reason, 'finished');
  assert.equal(result.elapsed, 10.8);
  assert.equal('place' in result, false);
  assert.equal(f.session.active, false);
  assert.equal(f.vehicle.position.z, 125);
});

test('a citation before progress evaluation wins over a same-step finish', () => {
  const f = fixture(); f.start(); f.step(3);
  f.vehicle.position.z = 110;
  f.session.cancel('citation received');
  f.session.postPhysics(0.05, 3, f.context);
  assert.equal(f.events.at(-1)[1].reason, 'citation received');
  assert.equal(f.events.filter(e => e[0] === 'end').length, 1);
});
