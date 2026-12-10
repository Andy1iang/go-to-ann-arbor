// Checkpoint progress owns the goal. This pilot never awards progress itself.
export function raceNavigationTarget(course, passed, position, speed = 0) {
  const checkpoints = course?.checkpoints || [], path = course?.path || [];
  if (!checkpoints.length || !position || passed >= checkpoints.length * (course.laps || 1)) return null;
  const cp = checkpoints[passed % checkpoints.length];
  const index = Math.max(0, Math.min(path.length - 1, cp.pathIndex ?? path.length - 1));
  const previous = passed % checkpoints.length ? checkpoints[passed % checkpoints.length - 1] : null;
  const begin = Math.max(0, Math.min(index, previous?.pathIndex ?? 0));
  const rawX = cp.dx ?? 0, rawZ = cp.dz ?? 1, norm = Math.hypot(rawX, rawZ) || 1;
  const dx = rawX / norm, dz = rawZ / norm;
  const side = (position.x - cp.x) * dx + (position.z - cp.z) * dz;
  const near = Math.hypot(position.x - cp.x, position.z - cp.z);
  const through = () => {
    const sign = side > 0 ? -1 : 1;
    return { x: cp.x + dx * sign * 10, z: cp.z + dz * sign * 10, checkpoint: cp, approachDx: dx * sign, approachDz: dz * sign };
  };
  if (!path.length) return through();
  let nearest = begin, best = Infinity;
  for (let i = begin; i <= index; i++) {
    const p = path[i], d = (p.x - position.x) ** 2 + (p.z - position.z) ** 2;
    if (d < best) { best = d; nearest = i; }
  }
  const look = Math.max(8, Math.min(22, Math.abs(speed) * 0.8));
  let target = nearest, length = 0, cornerDistance = Infinity;
  while (target < index && length < look) {
    const p = path[target], next = path[target + 1];
    length += Math.hypot(next.x - p.x, next.z - p.z);
    target++;
    if (target < index && target > 0) {
      const a = path[target - 1], b = path[target], c = path[target + 1];
      const ax = b.x - a.x, az = b.z - a.z, bx = c.x - b.x, bz = c.z - b.z;
      const angle = Math.abs(Math.atan2(ax * bz - az * bx, ax * bx + az * bz));
      const distance = Math.hypot(b.x - position.x, b.z - position.z);
      if (angle > 0.38 && distance > 4) { cornerDistance = distance; break; }
    }
  }
  // Close to the arch, target its centre and continue across it. Keep the
  // next path corner as the target when it is between the car and the arch.
  if (near < Math.max(16, Math.abs(speed) * 0.8) && !Number.isFinite(cornerDistance)) return through();
  const p = path[target] || cp;
  const before = path[Math.max(0, target - 1)] || position;
  const tangentLength = Math.hypot(p.x - before.x, p.z - before.z) || 1;
  return { x: p.x, z: p.z, checkpoint: cp, cornerDistance, approachDx: (p.x - before.x) / tangentLength, approachDz: (p.z - before.z) / tangentLength };
}

export function raceSteeringCommand({ position, heading = 0, speed = 0, target }) {
  if (!position || !target) return { headingError: 0, targetSpeed: 0 };
  const desired = Math.atan2(target.x - position.x, target.z - position.z);
  const angle = Math.atan2(Math.sin(desired - heading), Math.cos(desired - heading));
  const corner = Number.isFinite(target.cornerDistance) ? Math.sqrt(36 + 6 * Math.max(0, target.cornerDistance - 4)) : Infinity;
  return { headingError: angle, targetSpeed: Math.min(corner, Math.max(3, 25 / (1 + Math.abs(angle) * 2.5))) };
}

// A temporary steering point around a car; checkpoint progress remains the goal.
// Obstacles use {x,z,halfWidth,halfLength,yaw,speed,y?}.
export function raceAvoidanceTarget(state, target, obstacles = [], isClear = () => true) {
  if (!target) return null;
  const tx = target.x - state.x, tz = target.z - state.z, distance = Math.hypot(tx, tz);
  if (distance < 1) return null;
  // Avoid cars along the current waypoint approach. The final arch may face
  // another direction after a turn, so its normal is not the approach heading.
  const approachLength = Math.hypot(target.approachDx ?? 0, target.approachDz ?? 0);
  const fx = approachLength ? target.approachDx / approachLength : tx / distance;
  const fz = approachLength ? target.approachDz / approachLength : tz / distance;
  const rx = fz, rz = -fx;
  const selfWidth = state.halfWidth ?? 1, selfLength = state.halfLength ?? 2.2;
  let nearest = null, closest = Infinity;
  for (const o of obstacles) {
    if (!Number.isFinite(o.x) || !Number.isFinite(o.z) || (Number.isFinite(o.y) && Number.isFinite(state.y) && Math.abs(o.y - state.y) > 3)) continue;
    const dx = o.x - state.x, dz = o.z - state.z, along = dx * fx + dz * fz, side = dx * rx + dz * rz;
    if (along < -selfLength - (o.halfLength ?? 2.2) - 3 || along > 35 || Math.abs(side) > selfWidth + (o.halfWidth ?? 1) + 3) continue;
    if (along < closest) { closest = along; nearest = o; }
  }
  if (!nearest) return null;
  const width = selfWidth + (nearest.halfWidth ?? 1) + 2;
  const forward = selfLength + (nearest.halfLength ?? 2.2) + 5;
  const preference = state.avoidSide || 1;
  for (const side of [preference, -preference]) {
    const sideDistance = (state.x - nearest.x) * rx + (state.z - nearest.z) * rz;
    const ahead = side * sideDistance >= width - 0.6 ? forward : -forward;
    const x = nearest.x + rx * side * width + fx * ahead;
    const z = nearest.z + rz * side * width + fz * ahead;
    if (isClear(x, z, state.y) && isClear(nearest.x + rx * side * width, nearest.z + rz * side * width, state.y)) return { x, z, side, checkpoint: target.checkpoint };
  }
  return null;
}

// Integrate the physical pose. A bounded reverse manoeuvre gives the car room
// to turn after a static obstruction; dynamic contacts belong to the host.
export function stepRacePilot(state, target, dt, { isClear = () => true, topSpeed = 30, obstacleGap = Infinity, obstacleSpeed = 0, obstacles = [] } = {}) {
  const step = Math.max(0, Math.min(0.1, dt || 0));
  const x = state.x, z = state.z, yaw = state.yaw || 0, speed = Math.max(0, state.speed || 0);
  const avoidance = raceAvoidanceTarget(state, target, obstacles, isClear);
  const steering = raceSteeringCommand({ position: state, heading: yaw, speed, target: avoidance || target });
  let reverseTime = Math.max(0, state.reverseTime || 0), recoverySide = state.recoverySide || 0, reverseGear = !!state.reverseGear;
  if (!reverseTime && !isClear(x + Math.sin(yaw) * 1.5, z + Math.cos(yaw) * 1.5, state.y)) {
    const left = yaw - 0.6, right = yaw + 0.6;
    const lc = isClear(x - Math.sin(left) * 3, z - Math.cos(left) * 3, state.y);
    const rc = isClear(x - Math.sin(right) * 3, z - Math.cos(right) * 3, state.y);
    if (lc || rc) { reverseTime = 1.5; reverseGear = false; recoverySide = lc && rc ? (steering.headingError >= 0 ? -1 : 1) : lc ? -1 : 1; }
  }
  const recovering = reverseTime > 0;
  if (recovering && speed < 0.3) reverseGear = true;
  const reversing = recovering && reverseGear;
  const gapLimit = avoidance ? Infinity : Math.sqrt(Math.max(0, obstacleSpeed ** 2 + 12 * Math.max(0, obstacleGap - 2)));
  const wanted = recovering && !reverseGear ? 0 : reversing ? 2 : Math.min(topSpeed, steering.targetSpeed, avoidance ? 8 : Infinity, gapLimit);
  const acc = Math.max(-8, Math.min(4.8, (wanted - speed) * 2));
  const nextSpeed = Math.max(0, speed + acc * step);
  const yawLimit = Math.min(0.9, nextSpeed * 0.25, 6.4 / Math.max(2, nextSpeed));
  const yawRate = reversing ? recoverySide * yawLimit : Math.max(-yawLimit, Math.min(yawLimit, steering.headingError * 2));
  const nextYaw = yaw + yawRate * step, direction = reversing ? -1 : 1;
  const nx = x + Math.sin(nextYaw) * nextSpeed * step * direction, nz = z + Math.cos(nextYaw) * nextSpeed * step * direction;
  // Predict body overlap in each obstacle's oriented frame. Contacts are still
  // resolved by the host; this check only avoids steering into a known car.
  const clearOfCars = obstacles.every(o => {
    if (Number.isFinite(o.y) && Number.isFinite(state.y) && Math.abs(o.y - state.y) > 3) return true;
    const h = o.yaw || 0, fx = Math.sin(h), fz = Math.cos(h);
    const dx = nx - o.x, dz = nz - o.z;
    const relative = nextYaw - h, c = Math.abs(Math.cos(relative)), s = Math.abs(Math.sin(relative));
    const forward = (o.halfLength ?? 2.2) + (state.halfLength ?? 2.2) * c + (state.halfWidth ?? 1) * s;
    const side = (o.halfWidth ?? 1) + (state.halfWidth ?? 1) * c + (state.halfLength ?? 2.2) * s;
    return Math.abs(dx * fx + dz * fz) >= forward || Math.abs(dz * fx - dx * fz) >= side;
  });
  const clear = isClear(nx, nz, state.y) && clearOfCars;
  if (reversing) reverseTime = Math.max(0, reverseTime - step);
  if (!reverseTime) reverseGear = false;
  return { x: clear ? nx : x, y: state.y, z: clear ? nz : z, yaw: nextYaw, speed: clear ? nextSpeed : 0, acc: clear ? acc : -8, yawRate, reverseTime, recoverySide, reverseGear, avoidSide: avoidance?.side || 0 };
}
