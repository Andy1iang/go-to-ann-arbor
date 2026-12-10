import { advanceProgress, createProgress } from './race-core.js';

export function isRaceCar(mode, vehicle) {
  return mode === 'car' && !!vehicle && !vehicle.bike && !vehicle.train;
}

export function isRaceShortcut(event) {
  return event.code === 'KeyR' && !!event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey;
}

export function racerPosition(entity) {
  const p = entity.position || entity;
  return { x: p.x, y: p.y ?? entity.ay ?? entity._gy ?? 0, z: p.z };
}

// Solo stopwatch and ordered checkpoint lifecycle, independent of rendering.
// Elapsed time uses simulation steps and starts at Go, excluding the countdown.
export function createRaceSession({ lockPlayer, onEnd = () => {} }) {
  let run = null;
  let lastCourseId = null;

  function end(reason, { silent = false } = {}) {
    if (!run) return false;
    const previous = run;
    run = null;
    lockPlayer(previous.player.entity, false);
    onEnd({ reason, silent, elapsed: previous.player.progress.finishedAt ?? previous.elapsed });
    return true;
  }

  function begin({ course, vehicle, vehicleKey }) {
    if (!course?.checkpoints?.length || course.laps !== 1 || !vehicle) return false;
    end('restarted', { silent: true });
    run = {
      course, vehicleKey, state: 'countdown', remaining: 3, elapsed: 0, frameDt: null,
      player: { id: 'player', entity: vehicle, progress: createProgress(), previous: racerPosition(vehicle) },
    };
    lastCourseId = course.courseId;
    lockPlayer(vehicle, true);
    return true;
  }

  function validContext(context) {
    if (!run) return false;
    if (context.splitScreen) { end('split screen started'); return false; }
    if (!isRaceCar(context.mode, context.vehicle) || context.vehicle !== run.player.entity || context.vehicleKey !== run.vehicleKey) {
      end(context.mode === 'person' ? 'left the car' : 'changed transportation');
      return false;
    }
    return true;
  }

  function prePhysics(dt, context) {
    if (!validContext(context)) return;
    const step = Math.max(0, Number.isFinite(dt) ? dt : 0);
    run.frameDt = step;
    if (run.state === 'countdown') {
      run.frameDt = Math.max(0, step - run.remaining);
      run.remaining = Math.max(0, run.remaining - step);
      if (run.remaining <= 1e-9) {
        run.state = 'racing';
        lockPlayer(run.player.entity, false);
      }
    }
  }

  function postPhysics(dt, time, context) {
    if (!validContext(context)) return;
    const { player } = run;
    const position = racerPosition(player.entity);
    const step = run.frameDt ?? Math.max(0, Number.isFinite(dt) ? dt : 0);
    run.frameDt = null;
    if (run.state === 'racing' && step > 0) {
      player.progress = advanceProgress(run.course, player.progress, player.previous, position, run.elapsed, step);
      run.elapsed += step;
    }
    player.previous = position;
    if (player.progress.finishedAt != null) end('finished');
  }

  function snapshot() {
    if (!run) return null;
    return {
      course: run.course, state: run.state, countdown: Math.ceil(run.remaining), elapsed: run.elapsed,
      player: { id: 'player', progress: run.player.progress, position: racerPosition(run.player.entity) },
    };
  }

  return {
    begin, prePhysics, postPhysics, snapshot, cancel: end,
    get active() { return !!run; },
    get state() { return run?.state ?? 'idle'; },
    get lastCourseId() { return lastCourseId; },
  };
}
