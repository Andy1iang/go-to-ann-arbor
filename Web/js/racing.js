import { buildCourseCatalog } from './race-courses.js';
import { getCheckpoint, selectCourse } from './race-core.js';
import { createRaceSession, isRaceCar } from './race-session.js';
import { createRaceView } from './race-view.js';
import { raceVehicleFootprint } from './race-grid-lock.js';

// Coordinates the race with the existing game. Course rules and lifecycle remain
// independent of the renderer; traffic owns the opponent cars throughout.
export function createRacing({ scene, controllerManager: cm, trafficSystem: traffic, cameraSystem,
  mapSystem, groundHeight, teleport, showNotice, isSplitScreen, onStateChange = () => {},
  buildCatalog = buildCourseCatalog, makeView = createRaceView }) {
  const view = makeView({ scene, cameraSystem, mapSystem });
  let placing = false;
  let disposed = false;
  const context = () => ({
    mode: cm.activeMode, vehicle: cm.getActiveEntity(), vehicleKey: cm.carLook,
    splitScreen: isSplitScreen(),
  });
  const session = createRaceSession({
    lockPlayer: (vehicle, locked) => cm.setRaceGridLock(vehicle, locked),
    lockOpponents: (cars, locked) => traffic.setRaceCountdown(cars, locked),
    releaseOpponents: cars => traffic.releaseRaceOpponents(cars),
    onEnd: ({ reason, silent, place }) => {
      traffic.setRaceEnforcement(false);
      view.clear();
      onStateChange();
      if (silent) return;
      if (reason === 'finished') showNotice(`Finished ${['', '1st', '2nd', '3rd'][place]}`, 5);
      // Keep the full police citation visible; the disappearance of race
      // navigation signals cancellation without replacing that notice.
      else if (reason !== 'citation received') showNotice(`Race ended: ${reason}`, 3);
    },
  });

  const previousTeleport = cm.onBeforeTeleport;
  const previousMode = cm.onBeforeModeChange;
  const previousVehicle = cm.onBeforeVehicleChange;
  const onTeleport = (...args) => {
    previousTeleport?.(...args);
    if (!placing) session.cancel('teleported');
  };
  const onMode = (mode, before) => {
    previousMode?.(mode, before);
    session.cancel(mode === 'person' ? 'left the car' : 'changed transportation');
  };
  const onVehicle = (...args) => { previousVehicle?.(...args); session.cancel('changed transportation'); };
  cm.onBeforeTeleport = onTeleport;
  cm.onBeforeModeChange = onMode;
  cm.onBeforeVehicleChange = onVehicle;
  const unsubscribe = traffic.onCitation(() => session.cancel('citation received'));

  function start() {
    if (disposed) return false;
    const c = context();
    if (c.splitScreen) { showNotice('Street races are available in single player', 3); return false; }
    if (!isRaceCar(c.mode, c.vehicle)) { showNotice('Get in a car to race', 3); return false; }
    const vehicle = c.vehicle;
    const { halfLength, halfWidth } = raceVehicleFootprint(vehicle);
    const catalog = buildCatalog(traffic.network, { groundHeight, halfLength, halfWidth });
    const plans = new Map();
    const course = selectCourse(catalog, session.lastCourseId, Math.random, candidate => {
      const start = candidate.start;
      const landing = cm.findTeleportPosition(start.x, start.z, start.heading, 0, start.y);
      if (!landing || Math.hypot(landing.x - start.x, landing.z - start.z) > 0.1) return false;
      const plan = traffic.planRaceOpponents(candidate, { replaceCars: session.opponents });
      if (plan) plans.set(candidate.variantId + ':' + start.x + ':' + start.z, plan);
      return !!plan;
    });
    if (!course) { showNotice('No alternate race course is clear for this car. Try again shortly.', 4); return false; }
    const key = course.variantId + ':' + course.start.x + ':' + course.start.z;
    const opponents = traffic.startRaceOpponents(course, {
      playerTopSpeed: vehicle.drive?.speed ?? 30, plan: plans.get(key),
    });
    if (!opponents) { showNotice('The starting grid is busy. Try again shortly.', 3); return false; }
    placing = true;
    try {
      teleport(course.start);
      if (vehicle.trailer) {
        vehicle.trailer.placed = false;
        vehicle.trailer.yaw = vehicle.heading;
        cm.towTrailer(vehicle, 1 / 60, false);
        cm.poseTrailer(vehicle, 0);
      }
    } catch (error) {
      traffic.releaseRaceOpponents(opponents);
      session.cancel('race preparation failed', { silent: true });
      throw error;
    } finally { placing = false; }
    traffic.resetPolice();
    session.begin({ course, vehicle, vehicleKey: cm.carLook, opponents });
    syncTargets();
    showNotice(course.name + (course.laps > 1 ? ` · ${course.laps} laps` : ''), 3);
    view.update(session.snapshot());
    onStateChange();
    return true;
  }

  function syncTargets() {
    const snapshot = session.snapshot();
    traffic.setRaceEnforcement(snapshot?.state === 'racing');
    if (!snapshot) return;
    const { course } = snapshot;
    traffic.updateRaceTargets(session.opponents, snapshot.opponents.map(racer => {
      const { passed, finishedAt, disabled } = racer.progress;
      if (finishedAt != null || disabled) return null;
      return {
        course, passed, checkpoint: getCheckpoint(course, passed),
        previousCheckpoint: passed ? course.checkpoints[(passed - 1) % course.checkpoints.length] : course.start,
      };
    }));
  }
  function prePhysics(dt) {
    session.prePhysics(dt, context());
    syncTargets();
  }
  function postPhysics(dt, time) {
    cm.holdRaceGrid();
    session.postPhysics(dt, time, context());
    const snapshot = session.snapshot();
    if (snapshot) {
      // A bounded pace policy uses the distance to the current required arch,
      // with completed checkpoints dominating gap estimates.
      const distance = racer => {
        const cp = getCheckpoint(snapshot.course, racer.progress.passed);
        return racer.progress.passed * 160 - (cp ? Math.hypot(cp.x - racer.position.x, cp.z - racer.position.z) : 0);
      };
      const playerDistance = distance(snapshot.player);
      session.opponents.forEach((car, i) => { if (car.race) car.race.gap = distance(snapshot.opponents[i]) - playerDistance; });
    }
    view.update(snapshot);
  }
  function dispose() {
    if (disposed) return;
    disposed = true;
    session.cancel('disposed', { silent: true });
    unsubscribe();
    if (cm.onBeforeTeleport === onTeleport) cm.onBeforeTeleport = previousTeleport;
    if (cm.onBeforeModeChange === onMode) cm.onBeforeModeChange = previousMode;
    if (cm.onBeforeVehicleChange === onVehicle) cm.onBeforeVehicleChange = previousVehicle;
    view.dispose();
  }
  return { start, prePhysics, postPhysics, dispose,
    cancel: (reason, options) => session.cancel(reason, options),
    get active() { return session.active; },
  };
}
