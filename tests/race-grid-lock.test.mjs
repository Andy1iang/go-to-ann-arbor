import test from 'node:test';
import assert from 'node:assert/strict';
import { captureRaceGrid, holdRaceGrid, raceVehicleFootprint } from '../Web/js/race-grid-lock.js';

test('a countdown lock restores collision displacement, yaw, and motion', () => {
  const vehicle = { position: { x: 10, y: 2, z: 20 }, heading: 1, mesh: { position: {}, rotation: {} } };
  const lock = captureRaceGrid(vehicle);
  Object.assign(vehicle.position, { x: 100, y: 8, z: 120 });
  Object.assign(vehicle, { heading: 3, speed: 20, vx: 5, vz: 4, vy: 8, angularVel: 2, airborne: true, tumble: {} });
  holdRaceGrid(lock);
  assert.deepEqual(vehicle.position, { x: 10, y: 2, z: 20 });
  assert.deepEqual(vehicle.mesh.position, vehicle.position);
  assert.equal(vehicle.heading, 1);
  assert.equal(vehicle.mesh.rotation.y, 1);
  for (const key of ['speed', 'vx', 'vz', 'vy', 'angularVel']) assert.equal(vehicle[key], 0);
  assert.equal(vehicle.airborne, false);
  assert.equal(vehicle.tumble, null);
});

test('holding the grid preserves car identity and attached equipment', () => {
  const trailer = {}, cargo = {};
  const vehicle = { position: { x: 0, y: 0, z: 0 }, heading: 0, trailer, cargo, kind: 'pickup' };
  const lock = captureRaceGrid(vehicle);
  holdRaceGrid(lock); holdRaceGrid(lock);
  assert.equal(vehicle.trailer, trailer);
  assert.equal(vehicle.cargo, cargo);
  assert.equal(vehicle.kind, 'pickup');
  assert.doesNotThrow(() => holdRaceGrid(null));
});

test('negative trailer rear offsets expand the complete starting footprint', () => {
  const footprint = raceVehicleFootprint({ boxL: 3.5, boxW: 1.1, trailer: { spec: { rear: -15.25, halfW: 1.3 } } });
  assert.equal(footprint.halfLength, 18.75);
  assert.equal(footprint.halfWidth, 1.3);
});

test('traffic cannot push an attached trailer off its countdown grid', () => {
  const trailer = { hx: 0, hz: -2, yaw: 0, body: { position: { x: 0, y: 0, z: -6 }, heading: 0 } };
  const vehicle = { position: { x: 0, y: 0, z: 0 }, heading: 0, trailer };
  const lock = captureRaceGrid(vehicle);
  trailer.body.position.x = 10; trailer.body.speed = 5; trailer.hx = 8;
  holdRaceGrid(lock);
  assert.equal(trailer.body.position.x, 0);
  assert.equal(trailer.body.speed, 0);
  assert.equal(trailer.hx, 0);
});
