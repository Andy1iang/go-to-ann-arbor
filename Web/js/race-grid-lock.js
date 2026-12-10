// The locked pose is reapplied after traffic contacts as well as before driving.
// Keep it independent of THREE so collision displacement can be tested directly.
export function raceVehicleFootprint(vehicle) {
  const trailer = vehicle.trailer?.spec;
  return {
    halfLength: Math.max(3, vehicle.boxL ?? 3, (vehicle.boxL ?? 3) + (trailer ? Math.abs(trailer.rear ?? 8) : 0), vehicle.lifted ? 8 : 0),
    halfWidth: Math.max(1.2, vehicle.boxW ?? 1.2, trailer?.halfW ?? 0),
  };
}

export function captureRaceGrid(vehicle) {
  const trailer = vehicle.trailer;
  return { vehicle, position: { ...vehicle.position }, heading: vehicle.heading,
    trailer, trailerBody: trailer?.body ? { position: { ...trailer.body.position }, heading: trailer.body.heading } : null,
    trailerState: trailer ? Object.fromEntries(['hx', 'hz', 'ax', 'az', 'cx', 'cz', 'yaw', 'axleY', 'axleVy'].filter(key => key in trailer).map(key => [key, trailer[key]])) : null,
    trailerMesh: trailer?.mesh ? { position: { ...trailer.mesh.position }, rotation: { x: trailer.mesh.rotation.x, y: trailer.mesh.rotation.y, z: trailer.mesh.rotation.z } } : null,
  };
}

export function holdRaceGrid(lock) {
  if (!lock) return;
  const { vehicle, position, heading } = lock;
  Object.assign(vehicle.position, position);
  vehicle.heading = heading;
  vehicle.prevX = position.x;
  vehicle.prevZ = position.z;
  for (const key of ['speed', 'vx', 'vz', 'vy', 'angularVel', 'steerAngle', 'pitchVel', 'rollVel', 'heaveVel', 'yawVel']) vehicle[key] = 0;
  vehicle.airborne = false;
  vehicle.tumble = null;
  if (vehicle.mesh?.position) Object.assign(vehicle.mesh.position, position);
  if (vehicle.mesh?.rotation) vehicle.mesh.rotation.y = heading;
  if (lock.trailer && vehicle.trailer === lock.trailer) {
    Object.assign(lock.trailer, lock.trailerState);
    if (lock.trailerBody) {
      Object.assign(lock.trailer.body.position, lock.trailerBody.position);
      lock.trailer.body.heading = lock.trailerBody.heading;
      for (const key of ['speed', 'vx', 'vz', 'angularVel']) lock.trailer.body[key] = 0;
    }
    if (lock.trailerMesh) {
      Object.assign(lock.trailer.mesh.position, lock.trailerMesh.position);
      Object.assign(lock.trailer.mesh.rotation, lock.trailerMesh.rotation);
    }
  }
}
