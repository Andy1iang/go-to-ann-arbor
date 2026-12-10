// Pure policies shared by the traffic driver and race tests.
// baseSpeed remains accepted for callers of the earlier API; NPC cruise speed
// deliberately does not limit a race car.
export function raceTargetSpeed({ playerTopSpeed = 30, gap = 0, curvature = 0, baseSpeed = 30, pace = 1 } = {}) {
  const top = Math.max(5, Number.isFinite(playerTopSpeed) ? playerTopSpeed : 30);
  const adjustment = Math.max(-0.10, Math.min(0.10, -(Number.isFinite(gap) ? gap : 0) / 600));
  const turn = 1 / (1 + Math.max(0, curvature) * 8);
  const variation = Math.max(0.95, Math.min(1.05, Number.isFinite(pace) ? pace : 1));
  const target = (Math.min(44, top * 0.84) + top * adjustment) * variation;
  return Math.max(4, Math.min(48, top * 0.94, target) * turn);
}

export function chooseRaceMove(edge, routeEdges, routeIndex, moves = edge?.moves, routeLanes = null) {
  if (!edge || !Array.isArray(routeEdges) || !routeEdges.length || !Array.isArray(moves)) return null;
  if (routeEdges[routeIndex] !== edge) return null;
  const next = routeEdges[routeIndex + 1] || routeEdges[0];
  const nextIndex = routeIndex + 1 < routeEdges.length ? routeIndex + 1 : 0;
  const fromLane = routeLanes?.[routeIndex], toLane = routeLanes?.[nextIndex];
  return moves.find((move) => move.to === next && !move.to.closed && (fromLane == null || (move.out?.[fromLane] === toLane))) || null;
}

// Race roles borrow normal fleet slots and never take police or specialist vehicles.
export function raceOpponentEligible(v, replacing = false) {
  return !!v && (!v.race || replacing) && !v.isPolice && !v.cruiser && !v.ambulance && !v.reserve && !v.trap && !v.held && !v.onTrail && !v.curb && !v.moto && !v.big && !v.tr && !v.goal && !v.riderOff && !v.freewayCar && !v.parked && !v.homing && !v.chase;
}

// Copy the shared traffic driver rather than mutating it: all fleet cars may
// reference the same descriptor. Physical grip and emergency braking remain intact.
export function makeRaceDriver(base) {
  return { ...base, a: Math.max(4.8, base.a), b: Math.max(4, base.b), T: 0.65, s0: 1.2, aLat: Math.min(base.grip * 0.8, Math.max(6, base.aLat)), bMax: Math.max(8, base.bMax) };
}

// A friction-limited speed for an upcoming connector.
export function raceCornerSpeed({ curvature = 0, lateralAcceleration = 6, topSpeed = 48 } = {}) {
  const cap = Math.max(0, Number.isFinite(topSpeed) ? topSpeed : 48);
  const lat = Math.max(0, Number.isFinite(lateralAcceleration) ? lateralAcceleration : 6);
  return Math.min(cap, Math.sqrt(lat / Math.max(1e-6, Number.isFinite(curvature) ? curvature : 0)));
}

// The available stopping distance and closing speed bound the throttle demand.
export function raceLongitudinalAcceleration({ speed = 0, targetSpeed = 30, acceleration = 4.8, braking = 8, obstacleGap = Infinity, obstacleSpeed = 0 } = {}) {
  const v = Math.max(0, Number.isFinite(speed) ? speed : 0);
  const target = Math.max(0.1, Number.isFinite(targetSpeed) ? targetSpeed : 30);
  const a = Math.max(0, Number.isFinite(acceleration) ? acceleration : 4.8);
  const b = Math.max(0.1, Number.isFinite(braking) ? braking : 8);
  let result = Math.min(a * (1 - (v / target) ** 4), (target - v) * 2);
  if (Number.isFinite(obstacleGap)) {
    const lead = Math.max(0, Number.isFinite(obstacleSpeed) ? obstacleSpeed : 0);
    const available = Math.max(0.1, obstacleGap - 1);
    const safeSpeed = Math.sqrt(lead * lead + 2 * b * available);
    result = Math.min(result, (safeSpeed - v) * 2);
    if (obstacleGap < 1.5) result = Math.min(result, -b);
  }
  return Math.max(-b, Math.min(a, result));
}
