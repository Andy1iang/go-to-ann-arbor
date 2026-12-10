import test from 'node:test';
import assert from 'node:assert/strict';
import { raceReportsOffence } from '../Web/js/race-enforcement.js';
import { createWanted } from '../Web/js/wanted.js';

test('a real race speeding violation can raise wanted stars after the starting reset', () => {
  const wanted = createWanted();
  wanted.clear(10);
  assert.equal(wanted.stars, 0);
  wanted.offence('speed', 12, { detail: '65 in a 25', seen: raceReportsOffence('speed', true) });
  assert.ok(wanted.stars > 0);
  assert.match(wanted.citation(), /Speeding/);
});

test('race enforcement applies only while racing and requires an actual violation', () => {
  const wanted = createWanted();
  wanted.clear(0);
  wanted.update(3, 3, false);
  assert.equal(wanted.stars, 0, 'starting a race alone does not grant wanted stars');
  assert.equal(raceReportsOffence('speed', false), false);
  assert.equal(raceReportsOffence('unrelated', true), false);
  wanted.offence('speed', 4, { seen: raceReportsOffence('speed', false) });
  assert.equal(wanted.stars, 0, 'ordinary free-roam speeding keeps the original policy');
});

test('red-light violations are enforced during a race and pursuit survives race completion', () => {
  const wanted = createWanted();
  wanted.offence('red', 1, { seen: raceReportsOffence('red', true) });
  assert.ok(wanted.stars > 0);
  wanted.update(1, 2, false);
  assert.ok(wanted.stars > 0, 'ending race reporting does not clear the police record');
});
