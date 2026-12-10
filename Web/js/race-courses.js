// Geographic waypoints are fixed, while the actual route is resolved through the
// current traffic graph. Coordinates are metres east/south of Main and Liberty.
// Coordinates come from city-config.js: the airport at (223, 6026), the
// stadium at (-29, 1529), Gallup's livery at (3962, 316), and North Campus's
// mapped bounds (1700..4600, -3200..-1300). Road-side anchors are nearby.
export const COURSE_DEFINITIONS = [
  { id: 'south', name: 'South Ann Arbor', variants: [
    { id: 'south-airport-road-to-north', name: 'Briarwood to North Campus', anchors: [[240, 4800], [2300, -2000]], laps: 1 },
    { id: 'south-airport-road-to-gallup', name: 'Briarwood to Gallup Park', anchors: [[240, 4800], [3962, 316]], laps: 1 },
    { id: 'oakbrook-to-north', name: 'Oakbrook to North Campus', anchors: [[700, 4200], [3600, -2500]], laps: 1 },
    { id: 'industrial-to-gallup', name: 'Industrial Highway to Gallup Park', anchors: [[1536, 3917], [3962, 316]], laps: 1 }
  ] },
  { id: 'stadium', name: 'Big House Departures', variants: [
    { id: 'stadium-to-north', name: 'Big House to North Campus', anchors: [[-150, 1715], [2300, -2000]], laps: 1 },
    { id: 'stadium-to-huron-parkway', name: 'Big House to Huron Parkway', anchors: [[-150, 1715], [3600, -2500]], laps: 1 },
    { id: 'stadium-to-gallup', name: 'Big House to Gallup Park', anchors: [[-150, 1715], [3962, 316]], laps: 1 },
    { id: 'stadium-to-fernwood', name: 'Big House to Fernwood', anchors: [[-150, 1715], [4499, 3823]], laps: 1 }
  ] },
  { id: 'north', name: 'North Campus Departures', variants: [
    { id: 'north-to-jackson', name: 'North Campus to Jackson Avenue', anchors: [[2300, -2000], [-3275, -347]], laps: 1 },
    { id: 'north-to-airport-road', name: 'North Campus to Briarwood', anchors: [[2300, -2000], [240, 4800]], laps: 1 },
    { id: 'north-to-oakbrook', name: 'North Campus to Oakbrook', anchors: [[2300, -2000], [700, 4200]], laps: 1 },
    { id: 'north-to-industrial', name: 'North Campus to Industrial Highway', anchors: [[2300, -2000], [1536, 3917]], laps: 1 }
  ] }
];

export const MIN_COURSE_LENGTH = 6900;

const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
export function raceCheckpointDimensions(edge, vehicleHalfWidth = 1.2) {
  // At least twelve metres across and six metres high: a full-size semicircle
  // over the street. The trigger and rendered dome use these same dimensions.
  const radius = Math.max(6, edge.half ?? 0, vehicleHalfWidth + 1);
  return { halfWidth: radius, height: radius };
}
const midpoint = e => ({ x: e.sx + e.dx * e.len / 2, z: e.sz + e.dz * e.len / 2 });
// Dijkstra over (edge, lane), so every connector is a legal traffic move.
function routeBetween(first, lane, targets) {
  const targetSet = new Set(targets);
  const key = (e, l) => `${e.id}:${l}`;
  const start = key(first, lane), dist = new Map([[start, 0]]), prev = new Map(), states = new Map([[start, [first, lane]]]);
  const heap = [[0, start]];
  const push = item => { heap.push(item); let i = heap.length - 1; while (i) { const p = (i - 1) >> 1; if (heap[p][0] <= item[0]) break; heap[i] = heap[p]; i = p; } heap[i] = item; };
  const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { let i = 0; while (true) { let c = i * 2 + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++; if (heap[c][0] >= last[0]) break; heap[i] = heap[c]; i = c; } heap[i] = last; } return top; };
  while (heap.length) {
    const [cost, k] = pop();
    if (cost !== dist.get(k)) continue;
    const [edge, currentLane] = states.get(k);
    if (targetSet.has(edge) && k !== start) {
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
function nearbyEdges(edges, anchor, predicate = () => true, towards = null) {
  const ordered = [];
  for (const e of edges) {
    if (e.closed || !e.lanes?.length || !predicate(e)) continue;
    const p = midpoint(e), d = Math.hypot(p.x - anchor[0], p.z - anchor[1]);
    let penalty = 0;
    if (towards) {
      const vx = towards[0] - anchor[0], vz = towards[1] - anchor[1], magnitude = Math.hypot(vx, vz) || 1;
      const alignment = (e.dx * vx + e.dz * vz) / magnitude;
      if (alignment < -0.05) continue;
      penalty = (1 - alignment) * 75;
    }
    ordered.push({ e, d, score: d + penalty });
  }
  ordered.sort((a, b) => a.score - b.score);
  const nearest = ordered[0]?.d ?? 0;
  return ordered.filter(p => p.d <= nearest + 100).slice(0, 12).map(p => p.e);
}
function makeVariant(network, spec, options) {
  const starts = nearbyEdges(network.edges, spec.anchors[0], e => e.len >= 2 * options.halfLength + 8 && !e.freeway, spec.anchors[1]);
  for (const first of starts) for (let lane = 0; lane < first.lanes.length; lane++) {
    const variant = makeVariantFrom(network, spec, options, first, lane);
    if (variant && validateCourse(variant)) return variant;
  }
  return null;
}
function makeVariantFrom(network, spec, options, first, lane) {
  const { groundHeight, halfLength, halfWidth } = options;
  const states = [[first, lane]];
  for (let anchorIndex = 1; anchorIndex < spec.anchors.length; anchorIndex++) {
    const anchor = spec.anchors[anchorIndex];
    const targets = nearbyEdges(network.edges, anchor, e => !e.freeway, spec.anchors[anchorIndex + 1]);
    if (!targets.length) return null;
    const last = states[states.length - 1];
    if (targets.includes(last[0])) continue;
    const leg = routeBetween(last[0], last[1], targets);
    if (!leg) return null;
    states.push(...leg);
  }
  // Solo courses are point-to-point, with no completed circuit along the way.
  if (states.length < 3 || new Set(states.map(state => state[0])).size !== states.length) return null;
  const position = (e, l, s) => {
    const x = e.sx + e.dx * s + e.rx * e.lanes[l], z = e.sz + e.dz * s + e.rz * e.lanes[l];
    return { x, y: groundHeight(x, z), z, heading: Math.atan2(e.dx, e.dz), edge: e, lane: l, s };
  };
  const s0 = halfLength + 4;
  const start = position(first, lane, s0), grid = [];
  // Sample the complete starting footprint, including its corners.
  if (network.isRoadClear && [start, ...grid].some(p => {
    for (const a of [-halfLength, 0, halfLength]) for (const b of [-halfWidth, 0, halfWidth]) {
      if (!network.isRoadClear(p.x + first.dx * a + first.rx * b, p.z + first.dz * a + first.rz * b, 0.2)) return true;
    }
    return false;
  })) return null;
  const path = [], checkpoints = [];
  let length = 0, nextCheckpoint = 80;
  const append = (x, z) => {
    const point = { x, y: groundHeight(x, z), z };
    if (path.length) { const d = distance(path[path.length - 1], point); if (d < 0.01) return; length += d; }
    path.push(point);
  };
  for (let i = 0; i < states.length; i++) {
    const [e, l] = states[i];
    const begin = i === 0 ? s0 : 0;
    const end = i === states.length - 1 ? Math.max(0, e.len - 2) : e.len;
    const steps = Math.max(1, Math.ceil((end - begin) / 8));
    for (let j = 0; j <= steps; j++) {
      const s = begin + (end - begin) * j / steps, p = position(e, l, s);
      append(p.x, p.z);
      // Place checkpoints on the straight after the junction, avoiding stop lines.
      if (length >= nextCheckpoint && s >= Math.min(4, e.len * 0.2) && s <= e.len - Math.min(4, e.len * 0.2)) {
        checkpoints.push({ x: p.x, y: p.y, z: p.z, dx: e.dx, dz: e.dz, ...raceCheckpointDimensions(e, halfWidth), pathIndex: path.length - 1, distance: length });
        nextCheckpoint = length + 100;
      }
    }
    if (i + 1 < states.length) {
      const [f, m] = states[i + 1], curve = network.connector(e, l, f, m);
      for (let s = 4; s < curve.len; s += 4) { const p = network.curvePoint(curve, s, {}); append(p.x, p.z); }
    }
  }
  if (length < MIN_COURSE_LENGTH || !checkpoints.length) return null;
  const [last, lastLane] = states[states.length - 1], finish = position(last, lastLane, Math.max(0, last.len - 2));
  // Finish is a separate ordered occurrence, even if a preceding checkpoint is nearby.
  checkpoints.push({ x: finish.x, y: finish.y, z: finish.z, dx: last.dx, dz: last.dz, ...raceCheckpointDimensions(last, halfWidth), pathIndex: path.length - 1, distance: length });
  const direct = distance(start, finish);
  if (direct < 500 || length > direct * 2.15) return null;
  return { variantId: spec.id, name: spec.name, laps: spec.laps, path, checkpoints, start, grid, routeEdges: states.map(s => s[0]), routeLanes: states.map(s => s[1]), length, playerHalfLength: halfLength, playerHalfWidth: halfWidth };
}
// Validation is independent of rendering and can be repeated before each start,
// when road-work closures may have changed since the catalog was built.
export function validateCourse(course) {
  if (!course || course.laps !== 1 || !Array.isArray(course.path) || course.path.length < 2 ||
      !Array.isArray(course.checkpoints) || !course.checkpoints.length || !Array.isArray(course.routeEdges) ||
      !Array.isArray(course.routeLanes) || !course.routeEdges.length || course.routeEdges.length !== course.routeLanes.length ||
      !Array.isArray(course.grid) || course.grid.length !== 0) return false;
  const finite = (...values) => values.every(Number.isFinite);
  const point = p => p && finite(p.x, p.y, p.z);
  if (!point(course.start) || !course.path.every(point)) return false;
  const halfLength = course.playerHalfLength ?? 3, halfWidth = course.playerHalfWidth ?? 1.2;
  if (!finite(halfLength, halfWidth, course.length) || halfLength <= 0 || halfWidth <= 0 || course.length < MIN_COURSE_LENGTH) return false;
  const distances = [0];
  for (let i = 1; i < course.path.length; i++) distances.push(distances[i - 1] + distance(course.path[i - 1], course.path[i]));
  if (Math.abs(distances.at(-1) - course.length) > 1) return false;
  let previousIndex = -1, previousDistance = -Infinity;
  for (const cp of course.checkpoints) {
    if (!point(cp) || !finite(cp.dx, cp.dz, cp.halfWidth, cp.height, cp.distance) ||
        Math.hypot(cp.dx, cp.dz) < 1e-6 || cp.halfWidth < halfWidth || cp.height <= 0 ||
        !Number.isInteger(cp.pathIndex) || cp.pathIndex <= previousIndex || cp.pathIndex >= course.path.length ||
        cp.distance <= previousDistance || cp.distance > course.length + 1e-6) return false;
    // Markers must refer to the path they describe, rather than a disconnected street.
    if (distance(cp, course.path[cp.pathIndex]) > 10) return false;
    if (Math.abs(cp.distance - distances[cp.pathIndex]) > 1) return false;
    previousIndex = cp.pathIndex; previousDistance = cp.distance;
  }
  const finish = course.checkpoints.at(-1);
  if (finish.pathIndex !== course.path.length - 1 || Math.abs(finish.distance - course.length) > 1) return false;
  for (let i = 0; i < course.routeEdges.length; i++) {
    const edge = course.routeEdges[i], lane = course.routeLanes[i];
    if (!edge || edge.closed || !Array.isArray(edge.lanes) || !Number.isInteger(lane) || lane < 0 || lane >= edge.lanes.length ||
        !finite(edge.sx, edge.sz, edge.dx, edge.dz, edge.rx, edge.rz, edge.len, edge.lanes[lane]) || edge.len <= 0) return false;
    if (i) {
      const before = course.routeEdges[i - 1], fromLane = course.routeLanes[i - 1];
      if (!(before.moves || []).some(move => move.to === edge && move.out?.[fromLane] === lane)) return false;
    }
  }
  if (new Set(course.routeEdges).size !== course.routeEdges.length || distance(course.start, course.path.at(-1)) < 100) return false;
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

export function buildCourseCatalog(network, { groundHeight = () => 0, halfLength = 3, halfWidth = 1.2, definitions = COURSE_DEFINITIONS } = {}) {
  if (!network?.edges?.length || !network.connector || !network.curvePoint) return [];
  const options = { groundHeight, halfLength, halfWidth };
  return definitions.map(c => ({ id: c.id, name: c.name, variants: c.variants.map(v => makeVariant(network, v, options)).filter(validateCourse) })).filter(c => c.variants.length);
}
