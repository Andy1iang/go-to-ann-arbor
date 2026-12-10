import { buildCourseCatalog, validateCourse } from './race-courses.js';
import { selectCourse } from './race-core.js';
import { createRaceSession, isRaceCar } from './race-session.js';
import { createRaceView } from './race-view.js';
import { raceVehicleFootprint } from './race-grid-lock.js';
import { formatRunTime } from './race-presentation.js';

// Coordinates a solo timed run with the existing controller, traffic and maps.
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
    onEnd: ({ reason, silent, elapsed }) => {
      traffic.setRaceEnforcement(false);
      traffic.setRaceTrafficCourse(null);
      view.clear();
      onStateChange();
      if (silent) return;
      if (reason === 'finished') showNotice(`Finished · ${formatRunTime(elapsed)}`, 5);
      else if (reason === 'citation received') showNotice('Run failed · Citation received', 5);
      else showNotice(`Timed run ended: ${reason}`, 3);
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
    if (c.splitScreen) { showNotice('Timed runs are available in single player', 3); return false; }
    if (!isRaceCar(c.mode, c.vehicle)) { showNotice('Get in a car to start a timed run', 3); return false; }
    const vehicle = c.vehicle;
    const { halfLength, halfWidth } = raceVehicleFootprint(vehicle);
    const catalog = buildCatalog(traffic.network, { groundHeight, halfLength, halfWidth });
    const course = selectCourse(catalog, session.lastCourseId, Math.random, candidate => {
      if (!validateCourse(candidate)) return false;
      const start = candidate.start;
      const landing = cm.findTeleportPosition(start.x, start.z, start.heading, 0, start.y);
      if (!landing || Math.hypot(landing.x - start.x, landing.z - start.z) > 0.1) return false;
      return true;
    });
    if (!course) { showNotice('No alternate timed run is clear for this car. Try again shortly.', 4); return false; }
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
      session.cancel('run preparation failed', { silent: true });
      throw error;
    } finally { placing = false; }
    if (!session.begin({ course, vehicle, vehicleKey: cm.carLook })) {
      showNotice('Timed run unavailable. Please try another course.', 4);
      return false;
    }
    traffic.resetPolice();
    traffic.setRaceTrafficCourse(course);
    syncEnforcement();
    showNotice(`Timed Run · ${course.name}`, 3);
    view.update(session.snapshot());
    onStateChange();
    return true;
  }

  function syncEnforcement() {
    const snapshot = session.snapshot();
    traffic.setRaceEnforcement(snapshot?.state === 'racing');
  }
  function prePhysics(dt) {
    session.prePhysics(dt, context());
    syncEnforcement();
  }
  function postPhysics(dt, time) {
    cm.holdRaceGrid();
    session.postPhysics(dt, time, context());
    const snapshot = session.snapshot();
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
