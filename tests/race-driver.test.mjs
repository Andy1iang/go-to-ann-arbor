import test from 'node:test';
import assert from 'node:assert/strict';
import { raceTargetSpeed, chooseRaceMove } from '../Web/js/race-driver.js';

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
