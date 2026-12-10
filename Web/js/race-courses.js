// Geographic waypoints are fixed, while the actual route is resolved through the
// current traffic graph. Coordinates are metres east/south of Main and Huron.
export const COURSE_DEFINITIONS = [
  { id: 'downtown', name: 'Downtown Run', variants: [
    { id: 'liberty', anchors: [[-100, 100], [560, 40], [150, 700]], laps: 1 },
    { id: 'huron', anchors: [[-100, 100], [500, -200]], laps: 1 }
  ] },
  { id: 'campus', name: 'Campus Circuit', variants: [
    { id: 'two-laps', anchors: [[580, 120], [850, -150], [580, 120]], laps: 2 },
    { id: 'south-campus', anchors: [[580, 120], [1050, -100], [1300, 480], [600, 800]], laps: 1 }
  ] },
  { id: 'outer', name: 'Stadium Roads', variants: [
    { id: 'stadium', anchors: [[-150, 700], [500, 600]], laps: 1 },
    { id: 'west-side', anchors: [[-150, 700], [-600, 1450]], laps: 1 }
  ] }
];

const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
export function raceCheckpointDimensions(edge, vehicleHalfWidth = 1.2) {
  // At least twelve metres across and six metres high: a full-size semicircle
  // over the street. The trigger and rendered dome use these same dimensions.
  const radius = Math.max(6, edge.half ?? 0, vehicleHalfWidth + 1);
  return { halfWidth: radius, height: radius };
}
const midpoint = e => ({ x: e.sx + e.dx * e.len / 2, z: e.sz + e.dz * e.len / 2 });
function nearestEdge(edges, anchor, predicate = () => true) {
  let best = null, bd = Infinity;
  for (const e of edges) {
    if (e.closed || !e.lanes?.length || !predicate(e)) continue;
    const p = midpoint(e), d = Math.hypot(p.x - anchor[0], p.z - anchor[1]);
    if (d < bd) { best = e; bd = d; }
  }
  return best;
}
// Dijkstra over (edge, lane), so every connector is a legal traffic move.
function routeBetween(first, lane, target, targetLane = null) {
  const key = (e, l) => `${e.id}:${l}`;
  const start = key(first, lane), dist = new Map([[start, 0]]), prev = new Map(), states = new Map([[start, [first, lane]]]);
  const heap = [[0, start]];
  const push = item => { heap.push(item); let i = heap.length - 1; while (i) { const p = (i - 1) >> 1; if (heap[p][0] <= item[0]) break; heap[i] = heap[p]; i = p; } heap[i] = item; };
  const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { let i = 0; while (true) { let c = i * 2 + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++; if (heap[c][0] >= last[0]) break; heap[i] = heap[c]; i = c; } heap[i] = last; } return top; };
  while (heap.length) {
    const [cost, k] = pop();
    if (cost !== dist.get(k)) continue;
    const [edge, currentLane] = states.get(k);
    if (edge === target && k !== start && (targetLane == null || currentLane === targetLane)) {
      const result = []; let cursor = k;
      while (cursor !== start) { result.push(states.get(cursor)); cursor = prev.get(cursor); }
      return result.reverse();
    }
    for (const move of edge.moves || []) {
      const next = move.to, nextLane = move.out?.[currentLane];
      if (!next || next.closed || nextLane == null || nextLane < 0 || nextLane >= next.lanes.length) continue;
      const nk = key(next, nextLane), nd = cost + next.len + 10;
      if (nd >= (dist.get(nk) ?? Infinity)) continue;
      dist.set(nk, nd); prev.set(nk, k); states.set(nk, [next, nextLane]); push([nd, nk]);
    }
  }
  return null;
}
function makeVariant(network, spec, options) {
  const { groundHeight, halfLength, halfWidth } = options;
  const gridGap = 2 * halfLength + 5;
  const first = nearestEdge(network.edges, spec.anchors[0], e => e.len >= 2 * gridGap + 2 * halfLength + 12 && !e.freeway);
  if (!first) return null;
  const lane = 0, states = [[first, lane]];
  for (let anchorIndex = 1; anchorIndex < spec.anchors.length; anchorIndex++) {
    const anchor = spec.anchors[anchorIndex];
    const target = spec.laps > 1 && anchorIndex === spec.anchors.length - 1
      ? first : nearestEdge(network.edges, anchor, e => !e.freeway);
    if (!target) return null;
    const last = states[states.length - 1];
    if (last[0] === target) continue;
    const leg = routeBetween(last[0], last[1], target, target === first && spec.laps > 1 ? lane : null);
    if (!leg) return null;
    states.push(...leg);
  }
  if (states.length < 3) return null;
  const position = (e, l, s) => {
    const x = e.sx + e.dx * s + e.rx * e.lanes[l], z = e.sz + e.dz * s + e.rz * e.lanes[l];
    return { x, y: groundHeight(x, z), z, heading: Math.atan2(e.dx, e.dz), edge: e, lane: l, s };
  };
  const s0 = halfLength + 4;
  const start = position(first, lane, s0), grid = [position(first, lane, s0 + gridGap), position(first, lane, s0 + 2 * gridGap)];
  // Sample the whole footprint at each grid location, including corners.
  if (network.isRoadClear && [start, ...grid].some(p => {
    for (const a of [-halfLength, 0, halfLength]) for (const b of [-halfWidth, 0, halfWidth]) {
      if (!network.isRoadClear(p.x + first.dx * a + first.rx * b, p.z + first.dz * a + first.rz * b, 0.2)) return true;
    }
    return false;
  })) return null;
  const path = [], checkpoints = [];
  let length = 0, nextCheckpoint = Math.max(140, 2 * gridGap + 30);
  const append = (x, z) => {
    const point = { x, y: groundHeight(x, z), z };
    if (path.length) { const d = distance(path[path.length - 1], point); if (d < 0.01) return; length += d; }
    path.push(point);
  };
  for (let i = 0; i < states.length; i++) {
    const [e, l] = states[i];
    const begin = i === 0 ? s0 : 0;
    const end = i === states.length - 1 ? (spec.laps > 1 ? s0 : Math.max(0, e.len - 2)) : e.len;
    const steps = Math.max(1, Math.ceil((end - begin) / 8));
    for (let j = 0; j <= steps; j++) {
      const s = begin + (end - begin) * j / steps, p = position(e, l, s);
      append(p.x, p.z);
      // Place checkpoints on the straight after the junction, avoiding stop lines.
      if (length >= nextCheckpoint && s >= 8 && s <= e.len - 8) {
        checkpoints.push({ x: p.x, y: p.y, z: p.z, dx: e.dx, dz: e.dz, ...raceCheckpointDimensions(e, halfWidth), pathIndex: path.length - 1, distance: length });
        nextCheckpoint = length + 160;
      }
    }
    if (i + 1 < states.length) {
      const [f, m] = states[i + 1], curve = network.connector(e, l, f, m);
      for (let s = 4; s < curve.len; s += 4) { const p = network.curvePoint(curve, s, {}); append(p.x, p.z); }
    }
  }
  if (length < 500 || !checkpoints.length) return null;
  const [last, lastLane] = states[states.length - 1], finish = position(last, lastLane, spec.laps > 1 ? s0 : Math.max(0, last.len - 2));
  // Finish is a separate ordered occurrence, even if a preceding checkpoint is nearby.
  checkpoints.push({ x: finish.x, y: finish.y, z: finish.z, dx: last.dx, dz: last.dz, ...raceCheckpointDimensions(last, halfWidth), pathIndex: path.length - 1, distance: length });
  return { variantId: spec.id, laps: spec.laps, path, checkpoints, start, grid, routeEdges: states.map(s => s[0]), routeLanes: states.map(s => s[1]), length, playerHalfLength: halfLength, playerHalfWidth: halfWidth };
}
// Validation is independent of rendering and can be repeated before each start,
// when road-work closures may have changed since the catalog was built.
export function validateCourse(course) {
  if (!course || !Number.isInteger(course.laps) || course.laps < 1 || !Array.isArray(course.path) || course.path.length < 2 ||
      !Array.isArray(course.checkpoints) || !course.checkpoints.length || !Array.isArray(course.routeEdges) ||
      !Array.isArray(course.routeLanes) || !course.routeEdges.length || course.routeEdges.length !== course.routeLanes.length ||
      !Array.isArray(course.grid) || course.grid.length !== 2) return false;
  const finite = (...values) => values.every(Number.isFinite);
  const point = p => p && finite(p.x, p.y, p.z);
  if (!course.path.every(point)) return false;
  const halfLength = course.playerHalfLength ?? 3, halfWidth = course.playerHalfWidth ?? 1.2;
  if (!finite(halfLength, halfWidth, course.length) || halfLength <= 0 || halfWidth <= 0 || course.length <= 0) return false;
  let previousIndex = -1, previousDistance = -Infinity;
  for (const cp of course.checkpoints) {
    if (!point(cp) || !finite(cp.dx, cp.dz, cp.halfWidth, cp.height, cp.distance) ||
        Math.hypot(cp.dx, cp.dz) < 1e-6 || cp.halfWidth < halfWidth || cp.height <= 0 ||
        !Number.isInteger(cp.pathIndex) || cp.pathIndex <= previousIndex || cp.pathIndex >= course.path.length ||
        cp.distance <= previousDistance || cp.distance > course.length + 1e-6) return false;
    // Markers must refer to the path they describe, rather than a disconnected street.
    if (distance(cp, course.path[cp.pathIndex]) > 10) return false;
    previousIndex = cp.pathIndex; previousDistance = cp.distance;
  }
  for (let i = 0; i < course.routeEdges.length; i++) {
    const edge = course.routeEdges[i], lane = course.routeLanes[i];
    if (!edge || edge.closed || !Array.isArray(edge.lanes) || !Number.isInteger(lane) || lane < 0 || lane >= edge.lanes.length ||
        !finite(edge.sx, edge.sz, edge.dx, edge.dz, edge.rx, edge.rz, edge.len, edge.lanes[lane]) || edge.len <= 0) return false;
    if (i) {
      const before = course.routeEdges[i - 1], fromLane = course.routeLanes[i - 1];
      if (!(before.moves || []).some(move => move.to === edge && move.out?.[fromLane] === lane)) return false;
    }
  }
  if (course.laps > 1 && (course.routeEdges.at(-1) !== course.routeEdges[0] || course.routeLanes.at(-1) !== course.routeLanes[0])) return false;
  const edge = course.routeEdges[0], lane = course.routeLanes[0], poses = [course.start, ...course.grid];
  for (const p of poses) {
    if (!point(p) || !finite(p.heading, p.s) || p.edge !== edge || p.lane !== lane || p.s < halfLength || p.s > edge.len - halfLength) return false;
    const x = edge.sx + edge.dx * p.s + edge.rx * edge.lanes[lane];
    const z = edge.sz + edge.dz * p.s + edge.rz * edge.lanes[lane];
    if (Math.hypot(p.x - x, p.z - z) > 0.1) return false;
  }
  for (let i = 1; i < poses.length; i++) if (poses[i].s - poses[i - 1].s < 2 * halfLength + 1) return false;
  return true;
}

export function buildCourseCatalog(network, { groundHeight = () => 0, halfLength = 3, halfWidth = 1.2 } = {}) {
  if (!network?.edges?.length || !network.connector || !network.curvePoint) return [];
  const options = { groundHeight, halfLength, halfWidth };
  return COURSE_DEFINITIONS.map(c => ({ id: c.id, name: c.name, variants: c.variants.map(v => makeVariant(network, v, options)).filter(validateCourse) })).filter(c => c.variants.length);
}
