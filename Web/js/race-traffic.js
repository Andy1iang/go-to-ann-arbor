// Spatial race corridor for ordinary-traffic density decisions. This module does
// not move or remove vehicles; the traffic system owns that lifecycle.
const CELL = 64;
const CORRIDOR = 40;
const DECK_TOLERANCE = 5;
const assigned = new WeakMap();
let nextIdentity = 0;

function keepVehicle(vehicle) {
  // Traffic assigns each ordinary car a stable shuffled rank. Other callers
  // get a stable identity tied to the object, not its changing position.
  let rank = vehicle.freewayCar ? vehicle.fwRank : vehicle.rank;
  if (!Number.isInteger(rank) || rank < 0) {
    if (!assigned.has(vehicle)) assigned.set(vehicle, nextIdentity++);
    rank = assigned.get(vehicle);
  }
  return rank % 4 === 0;
}

export function createRaceTrafficProfile(course) {
  if (!Array.isArray(course?.path) || course.path.length < 2) return null;
  const cells = new Map();
  for (let i = 1; i < course.path.length; i++) {
    const a = course.path[i - 1], b = course.path[i];
    if (!a || !b || ![a.x, a.y, a.z, b.x, b.y, b.z].every(Number.isFinite)) continue;
    const dx = b.x - a.x, dz = b.z - a.z;
    if (dx * dx + dz * dz < 1e-8) continue;
    const segment = { a, b, dx, dz, lengthSquared: dx * dx + dz * dz };
    for (let x = Math.floor((Math.min(a.x, b.x) - CORRIDOR) / CELL); x <= Math.floor((Math.max(a.x, b.x) + CORRIDOR) / CELL); x++) {
      for (let z = Math.floor((Math.min(a.z, b.z) - CORRIDOR) / CELL); z <= Math.floor((Math.max(a.z, b.z) + CORRIDOR) / CELL); z++) {
        const key = `${x},${z}`;
        if (!cells.has(key)) cells.set(key, []);
        cells.get(key).push(segment);
      }
    }
  }
  return cells.size ? { cells } : null;
}

// True means eligible ordinary traffic is inside the corridor and belongs to
// the stable 75% reduction group. Cops, emergency vehicles, riders, special
// vehicles, race cars and cars without a known road-deck height are retained.
export function shouldSuppressRaceTraffic(profile, vehicle, position = vehicle) {
  if (!profile?.cells || !vehicle || typeof vehicle !== 'object' || !position) return false;
  if (vehicle.race || vehicle.isPolice || vehicle.cruiser || vehicle.chase || vehicle.trap || vehicle.reserve ||
      vehicle.ambulance || vehicle.bus || vehicle.riderRig || vehicle.riderOff || vehicle.moto || vehicle.curb ||
      vehicle.onTrail || vehicle.ride || vehicle.big || vehicle.tr || vehicle.trailer || vehicle.goal || vehicle.held ||
      vehicle.bodyType === 'rollback') return false;
  const { x, z } = position;
  const y = position.y ?? vehicle.ay ?? vehicle._gy;
  if (![x, y, z].every(Number.isFinite) || keepVehicle(vehicle)) return false;
  const segments = profile.cells.get(`${Math.floor(x / CELL)},${Math.floor(z / CELL)}`) || [];
  for (const segment of segments) {
    const { a, b, dx, dz, lengthSquared } = segment;
    const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / lengthSquared));
    const px = a.x + dx * t, pz = a.z + dz * t, py = a.y + (b.y - a.y) * t;
    if ((x - px) ** 2 + (z - pz) ** 2 <= CORRIDOR ** 2 && Math.abs(y - py) <= DECK_TOLERANCE) return true;
  }
  return false;
}
