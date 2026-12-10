// Pure race selection, crossing and standings rules.
export function selectCourse(catalog, lastCourseId, random = Math.random, validate = () => true) {
  const choices = (catalog || []).filter(c => c.id !== lastCourseId).map(c => ({
    course: c, variants: (c.variants || []).filter(v => validate(v, c))
  })).filter(c => c.variants.length);
  if (!choices.length) return null;
  const pick = a => a[Math.min(a.length - 1, Math.max(0, Math.floor(random() * a.length)))];
  const { course, variants } = pick(choices);
  const variant = pick(variants);
  return { ...variant, courseId: course.id, name: variant.name || course.name };
}

export function checkpointCrossing(from, to, checkpoint) {
  const { x, z, dx, dz } = checkpoint;
  const norm = Math.hypot(dx, dz);
  if (!norm) return null;
  const nx = dx / norm, nz = dz / norm;
  const a = (from.x - x) * nx + (from.z - z) * nz;
  const b = (to.x - x) * nx + (to.z - z) * nz;
  // Starting on the plane must not grant another crossing on the next step.
  if (Math.abs(a - b) < 1e-7 || Math.abs(a) < 1e-7 || a * b > 0) return null;
  const t = a / (a - b);
  if (t < 0 || t > 1) return null;
  const px = from.x + (to.x - from.x) * t - x;
  const pz = from.z + (to.z - from.z) * t - z;
  const y = (from.y ?? 0) + ((to.y ?? 0) - (from.y ?? 0)) * t - (checkpoint.y ?? 0);
  const height = checkpoint.height ?? 4;
  // A car under a bridge must not cross its elevated road deck. Above the
  // surface, the opening narrows toward the top of the arch.
  if (y < -1 || y > height || height <= 0) return null;
  const opening = checkpoint.halfWidth * Math.sqrt(Math.max(0, 1 - (Math.max(0, y) / height) ** 2));
  if (Math.abs(-nz * px + nx * pz) > opening + 0.5) return null;
  return t;
}

export function createProgress() { return { passed: 0, finishedAt: null }; }
export function getCheckpoint(course, passed) {
  const cps = course.checkpoints || [];
  if (!cps.length || passed >= cps.length * (course.laps || 1)) return null;
  return cps[passed % cps.length];
}
export function advanceProgress(course, progress, from, to, time, dt) {
  const result = { ...progress };
  if (result.finishedAt != null) return result;
  let previousFraction = -1;
  const limit = (course.checkpoints || []).length * (course.laps || 1);
  while (result.passed < limit) {
    const cp = getCheckpoint(course, result.passed);
    const t = checkpointCrossing(from, to, cp);
    if (t == null || t <= previousFraction + 1e-7) break;
    previousFraction = t;
    result.passed++;
    if (result.passed === limit) result.finishedAt = time + dt * t;
  }
  return result;
}

// Project only onto the path between the previous and next checkpoint.
function segmentProgress(course, racer) {
  const path = course.path || [], cps = course.checkpoints || [];
  if (path.length < 2 || !cps.length || !racer.position) return 0;
  const n = racer.progress.passed % cps.length;
  const start = racer.progress.passed === 0 ? 0 : (cps[(n + cps.length - 1) % cps.length].pathIndex ?? 0);
  const end = cps[n].pathIndex ?? path.length - 1;
  let best = Infinity, along = 0, traveled = 0;
  const indices = [];
  if (start <= end) for (let i = start; i < end; i++) indices.push(i);
  else { for (let i = start; i < path.length - 1; i++) indices.push(i); for (let i = 0; i < end; i++) indices.push(i); }
  for (const i of indices) {
    const a = path[i], b = path[i + 1], dx = b.x - a.x, dz = b.z - a.z, l2 = dx * dx + dz * dz, len = Math.sqrt(l2);
    if (!len) continue;
    const t = Math.max(0, Math.min(1, ((racer.position.x - a.x) * dx + (racer.position.z - a.z) * dz) / l2));
    const d = (racer.position.x - a.x - dx * t) ** 2 + (racer.position.z - a.z - dz * t) ** 2;
    if (d < best) { best = d; along = traveled + len * t; }
    traveled += len;
  }
  return along;
}
export function rankRacers(course, racers) {
  return [...racers].sort((a, b) => {
    const af = a.progress.finishedAt, bf = b.progress.finishedAt;
    if (af != null || bf != null) {
      if (af == null) return 1;
      if (bf == null) return -1;
      if (af !== bf) return af - bf;
    }
    if (!!a.progress.disabled !== !!b.progress.disabled) return a.progress.disabled ? 1 : -1;
    return b.progress.passed - a.progress.passed || segmentProgress(course, b) - segmentProgress(course, a) || String(a.id).localeCompare(String(b.id));
  });
}
