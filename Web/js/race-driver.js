// Pure policies shared by the traffic driver and race tests.
export function raceTargetSpeed({ playerTopSpeed = 30, gap = 0, curvature = 0, baseSpeed = 30, pace = 1 } = {}) {
  const top = Math.max(5, Number.isFinite(playerTopSpeed) ? playerTopSpeed : 30);
  const adjustment = Math.max(-0.10, Math.min(0.10, -(Number.isFinite(gap) ? gap : 0) / 600));
  const turn = 1 / (1 + Math.max(0, curvature) * 8);
  const variation = Math.max(0.95, Math.min(1.05, Number.isFinite(pace) ? pace : 1));
  const target = Math.min((Number.isFinite(baseSpeed) ? baseSpeed : top) * 1.8, top * (0.78 + adjustment)) * variation;
  return Math.max(4, Math.min(top * 0.93, target) * turn);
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
  return { ...base, a: base.a * 1.15, T: Math.max(0.65, base.T * 0.7), s0: Math.max(1, base.s0 * 0.7), aLat: Math.min(base.grip * 0.8, base.aLat * 1.2) };
}
