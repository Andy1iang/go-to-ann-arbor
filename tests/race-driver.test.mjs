import test from 'node:test';
import assert from 'node:assert/strict';
import { raceTargetSpeed, chooseRaceMove, raceOpponentEligible, makeRaceDriver } from '../Web/js/race-driver.js';

test('race pace stays attainable in a slow player car', () => {
  const speed = raceTargetSpeed({ playerTopSpeed: 15, baseSpeed: 60, gap: 0, curvature: 0 });
  assert.ok(Number.isFinite(speed) && speed > 0 && speed <= 15 * 1.15);
});

test('pace changes are bounded even with a huge gap', () => {
  for (const gap of [-100000, 100000]) {
    const speed = raceTargetSpeed({ playerTopSpeed: 30, baseSpeed: 30, gap, curvature: 0 });
    assert.ok(speed >= 10 && speed <= 36);
  }
});

test('opponents slow down for a tight bend', () => {
  const straight = raceTargetSpeed({ playerTopSpeed: 30, baseSpeed: 30, gap: 0, curvature: 0 });
  const bend = raceTargetSpeed({ playerTopSpeed: 30, baseSpeed: 30, gap: 0, curvature: 0.2 });
  assert.ok(bend > 0 && bend < straight);
});

test('route choice uses the connected authored successor rather than a random turn', () => {
  const a = { id: 'a' }, b = { id: 'b' }, wrong = { id: 'wrong' };
  const turn = { to: b, turn: 'L' }, other = { to: wrong, turn: 'S' };
  a.moves = [other, turn];
  assert.equal(chooseRaceMove(a, [a, b], 0, a.moves), turn);
});

test('repeated edges use the current route occurrence', () => {
  const a = { id: 'a' }, b = { id: 'b' }, c = { id: 'c' };
  const first = { to: b }, second = { to: c };
  a.moves = [first, second];
  assert.equal(chooseRaceMove(a, [a, b, a, c], 2, a.moves), second);
});

test('closed or disconnected successors do not invent a route', () => {
  const a = { id: 'a' }, b = { id: 'b', closed: true };
  a.moves = [{ to: b }];
  assert.equal(chooseRaceMove(a, [a, b], 0, a.moves), null);
  b.closed = false;
  assert.equal(chooseRaceMove(a, [a, b], 0, []), null);
});

test('authored lanes reject a turn that cannot reach the required outgoing lane', () => {
  const a = { id: 'a' }, b = { id: 'b' };
  const wrong = { to: b, out: [-1, 0] }, right = { to: b, out: [1, -1] };
  assert.equal(chooseRaceMove(a, [a, b], 0, [wrong, right], [0, 1]), right);
  assert.equal(chooseRaceMove(a, [a, b], 0, [wrong], [0, 1]), null);
});

test('a large lead slows a rival while a deficit only grants bounded catch-up', () => {
  const pace = gap => raceTargetSpeed({ playerTopSpeed: 30, baseSpeed: 30, curvature: 0, gap });
  assert.ok(pace(500) < pace(0));
  assert.ok(pace(-500) > pace(0));
  assert.ok(pace(-500) < 30);
});

test('race selection rejects stationary and specialist roles, including off-duty police', () => {
  assert.equal(raceOpponentEligible({}), true);
  for (const flag of ['parked', 'homing', 'chase', 'cruiser', 'ambulance', 'held', 'reserve', 'moto', 'riderOff']) {
    assert.equal(raceOpponentEligible({ [flag]: true }), false, flag);
  }
  assert.equal(raceOpponentEligible({ race: {} }), false);
  assert.equal(raceOpponentEligible({ race: {} }, true), true);
  assert.equal(raceOpponentEligible({ race: {}, held: true }, true), false);
});

test('aggressive race settings preserve the shared traffic driver and physical braking limits', () => {
  const base = Object.freeze({ a: 2, T: 1.5, s0: 2, aLat: 3, grip: 8, b: 3, bMax: 9 });
  const race = makeRaceDriver(base);
  assert.notEqual(race, base);
  assert.ok(race.a > base.a && race.T < base.T && race.s0 < base.s0);
  assert.ok(race.aLat > base.aLat && race.aLat <= base.grip);
  assert.equal(race.bMax, base.bMax);
  assert.equal(race.grip, base.grip);
  assert.equal(base.T, 1.5);
});

test('rival pace varies while both cars remain within the player speed limit', () => {
  const speed = pace => raceTargetSpeed({ playerTopSpeed: 30, baseSpeed: 30, gap: 0, pace });
  assert.ok(speed(0.95) < speed(1.05));
  assert.ok(speed(1.05) < 30);
  assert.equal(speed(100), speed(1.05), 'random pace cannot grant arbitrary speed');
  const fleetSpeed = pace => raceTargetSpeed({ playerTopSpeed: 34, baseSpeed: 11.8, gap: 0, pace });
  assert.ok(fleetSpeed(0.95) < fleetSpeed(1.05), 'variation also applies when the fleet car speed sets the limit');
});
