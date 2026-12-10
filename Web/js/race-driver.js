// Pure policies shared by the traffic driver and race tests.
export function raceTargetSpeed({ playerTopSpeed = 30, gap = 0, curvature = 0, baseSpeed = 30 } = {}) {
  const top = Math.max(5, Number.isFinite(playerTopSpeed) ? playerTopSpeed : 30);
  const adjustment = Math.max(-0.10, Math.min(0.10, -(Number.isFinite(gap) ? gap : 0) / 600));
  const turn = 1 / (1 + Math.max(0, curvature) * 8);
  return Math.max(4, Math.min(top * 0.93, (Number.isFinite(baseSpeed) ? baseSpeed : top) * 1.8, top * (0.78 + adjustment)) * turn);
}

export function chooseRaceMove(edge, routeEdges, routeIndex, moves = edge?.moves, routeLanes = null) {
  if (!edge || !Array.isArray(routeEdges) || !routeEdges.length || !Array.isArray(moves)) return null;
  if (routeEdges[routeIndex] !== edge) return null;
  const next = routeEdges[routeIndex + 1] || routeEdges[0];
  const nextIndex = routeIndex + 1 < routeEdges.length ? routeIndex + 1 : 0;
  const fromLane = routeLanes?.[routeIndex], toLane = routeLanes?.[nextIndex];
  return moves.find((move) => move.to === next && !move.to.closed && (fromLane == null || (move.out?.[fromLane] === toLane))) || null;
}
