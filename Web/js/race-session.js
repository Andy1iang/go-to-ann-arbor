import { advanceProgress, createProgress, rankRacers } from './race-core.js';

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

// This lifecycle has no renderer or input dependency. The host supplies physical
// locks, NPC handoff and notices, so each transition can be tested on its own.
export function createRaceSession({ lockPlayer, lockOpponents, releaseOpponents, onEnd = () => {} }) {
  let race = null;
  let lastCourseId = null;

  function release(racers) {
    const pending = racers.filter(r => !r.released);
    for (const r of pending) r.released = true;
    if (pending.length) releaseOpponents(pending.map(r => r.entity));
  }

  function end(reason, { silent = false, place = null, preserveOpponents = [] } = {}) {
    if (!race) return false;
    const previous = race;
    race = null;
    lockPlayer(previous.player.entity, false);
    const retained = new Set(preserveOpponents);
    const retiring = previous.opponents.filter(r => !retained.has(r.entity));
    lockOpponents(retiring.map(r => r.entity), false);
    release(retiring);
    onEnd({ reason, silent, place });
    return true;
  }

  function begin({ course, vehicle, vehicleKey, opponents }) {
    if (!course?.checkpoints?.length || !vehicle || opponents?.length !== 2 || new Set(opponents).size !== 2) return false;
    // Traffic may reuse either old car for the new grid. Their newly assigned
    // race roles must survive cleanup of the previous race.
    end('restarted', { silent: true, preserveOpponents: opponents });
    const racer = (id, entity) => ({ id, entity, progress: createProgress(), previous: racerPosition(entity), released: false });
    race = {
      course, vehicleKey, state: 'countdown', remaining: 3,
      player: racer('player', vehicle),
      opponents: opponents.map((v, i) => racer(`rival-${i + 1}`, v)),
    };
    lastCourseId = course.courseId;
    lockPlayer(vehicle, true);
    lockOpponents(opponents, true);
    return true;
  }

  function validContext(context) {
    if (!race) return false;
    if (context.splitScreen) { end('split screen started'); return false; }
    if (!isRaceCar(context.mode, context.vehicle) || context.vehicle !== race.player.entity || context.vehicleKey !== race.vehicleKey) {
      end(context.mode === 'person' ? 'left the car' : 'changed transportation');
      return false;
    }
    return true;
  }

  function prePhysics(dt, context) {
    if (!validContext(context)) return;
    if (race.state === 'countdown') {
      race.remaining = Math.max(0, race.remaining - dt);
      if (race.remaining <= 1e-9) {
        race.state = 'racing';
        lockPlayer(race.player.entity, false);
        lockOpponents(race.opponents.map(r => r.entity), false);
      }
    }
  }

  function postPhysics(dt, time, context) {
    if (!validContext(context)) return;
    const active = race;
    for (const racer of [active.player, ...active.opponents]) {
      const position = racerPosition(racer.entity);
      // A wreck or a car taken out of traffic no longer has a physical racing
      // body. Retire its role instead of leaving a marker at its last location.
      if (racer !== active.player && 'edge' in racer.entity && !racer.entity.edge && racer.progress.finishedAt == null) {
        racer.progress = { ...racer.progress, disabled: true };
        release([racer]);
      }
      if (active.state === 'racing' && !racer.progress.disabled) racer.progress = advanceProgress(active.course, racer.progress, racer.previous, position, time, dt);
      racer.previous = position;
    }
    // Resolve everyone in this step before ranking the player, including bots
    // that cross the finish a fraction of a frame earlier or later.
    const standings = ranked(active);
    release(active.opponents.filter(r => r.progress.finishedAt != null));
    if (active.player.progress.finishedAt != null) end('finished', { place: standings.findIndex(r => r.id === 'player') + 1 });
  }

  function ranked(active) {
    return rankRacers(active.course, [active.player, ...active.opponents].map(r => ({
      id: r.id, progress: r.progress, position: racerPosition(r.entity),
    })));
  }

  function snapshot() {
    if (!race) return null;
    const visible = r => ({ id: r.id, progress: r.progress, position: racerPosition(r.entity) });
    return {
      course: race.course, state: race.state, countdown: Math.ceil(race.remaining),
      player: visible(race.player), opponents: race.opponents.map(visible),
      place: ranked(race).findIndex(r => r.id === 'player') + 1,
    };
  }

  return {
    begin, prePhysics, postPhysics, snapshot, cancel: end,
    get active() { return !!race; },
    get state() { return race?.state ?? 'idle'; },
    get lastCourseId() { return lastCourseId; },
    get opponents() { return race?.opponents.map(r => r.entity) ?? []; },
  };
}
