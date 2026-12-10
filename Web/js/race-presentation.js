// Shared, side-effect-free race navigation data for the world view and both maps.
export function raceArrowAngle(position, target, cameraHeading) {
  return cameraHeading - Math.atan2(target.x - position.x, target.z - position.z);
}

export function raceProgressLabel(course, passed) {
  const count = course.checkpoints.length;
  if (!count) return '';
  const lap = Math.min(course.laps, Math.floor(passed / count) + 1);
  const checkpoint = passed >= count * course.laps ? count : passed % count + 1;
  return `${course.laps > 1 ? `Lap ${lap}/${course.laps} · ` : ''}Checkpoint ${checkpoint}/${count}`;
}

export function raceOverlayData(snapshot) {
  if (!snapshot?.course?.checkpoints?.length) return null;
  const { course, player } = snapshot;
  const count = course.checkpoints.length;
  const total = count * course.laps;
  const passed = Math.min(player.progress.passed, total);
  const next = passed < total ? course.checkpoints[passed % count] : null;
  const preview = passed + 1 < total ? course.checkpoints[(passed + 1) % count] : null;
  const inLap = passed % count;
  const previous = inLap ? course.checkpoints[inLap - 1] : null;
  return {
    path: course.path,
    completedThrough: previous?.pathIndex ?? 0,
    next, preview, finish: course.checkpoints[count - 1],
    rivals: snapshot.opponents.filter(opponent => opponent.progress.finishedAt == null && !opponent.progress.disabled),
    label: raceProgressLabel(course, passed),
  };
}
