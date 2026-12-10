// Shared, side-effect-free race navigation data for the world view and both maps.
export function raceArrowAngle(position, target, cameraHeading) {
  return cameraHeading - Math.atan2(target.x - position.x, target.z - position.z);
}

export function formatRunTime(seconds) {
  const hundredths = Math.floor(Math.max(0, Number.isFinite(seconds) ? seconds : 0) * 100);
  const minutes = Math.floor(hundredths / 6000);
  const wholeSeconds = Math.floor(hundredths / 100) % 60;
  return `${minutes}:${String(wholeSeconds).padStart(2, '0')}.${String(hundredths % 100).padStart(2, '0')}`;
}

export function raceProgressLabel(course, passed) {
  const total = course.checkpoints.length;
  if (!total) return '';
  return `Checkpoint ${Math.min(total, Math.max(1, passed + 1))}/${total}`;
}

export function raceOverlayData(snapshot) {
  if (!snapshot?.course?.checkpoints?.length) return null;
  const { course, player } = snapshot;
  const count = course.checkpoints.length;
  const passed = Math.max(0, Math.min(player.progress.passed, count));
  const next = course.checkpoints[passed] ?? null;
  const preview = course.checkpoints[passed + 1] ?? null;
  const previous = passed ? course.checkpoints[passed - 1] : null;
  return {
    path: course.path,
    completedThrough: previous?.pathIndex ?? 0,
    next, preview, finish: course.checkpoints[count - 1],
    label: raceProgressLabel(course, passed),
  };
}
