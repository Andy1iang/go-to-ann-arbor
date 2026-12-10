import * as THREE from 'three/webgpu';
import { raceArrowAngle, raceOverlayData } from './race-presentation.js';

// Two reusable semicircles; their local X axis spans the road and local Y is up.
export function createRaceView({ scene, cameraSystem, mapSystem }) {
  const geometry = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(
    Array.from({ length: 33 }, (_, i) => {
      const a = Math.PI * i / 32;
      return new THREE.Vector3(Math.cos(a), Math.sin(a), 0);
    }), false), 64, 0.035, 6, false);
  const materials = [
    new THREE.MeshBasicMaterial({ color: 0x49f5ff, transparent: true, opacity: 0.95, depthWrite: false }),
    new THREE.MeshBasicMaterial({ color: 0x49f5ff, transparent: true, opacity: 0.24, depthWrite: false }),
    new THREE.MeshBasicMaterial({ color: 0xffdd65, transparent: true, opacity: 0.95, depthWrite: false }),
  ];
  const arches = [new THREE.Mesh(geometry, materials[0]), new THREE.Mesh(geometry, materials[1])];
  for (const arch of arches) { arch.visible = false; scene.add(arch); }
  const hud = document.getElementById('race-hud');
  const arrow = document.getElementById('race-arrow');
  const progress = document.getElementById('race-progress');
  const countdown = document.getElementById('race-countdown');
  const rivals = [document.getElementById('race-rival-1'), document.getElementById('race-rival-2')];
  const canvas = document.querySelector('#canvas-container canvas');
  const direction = new THREE.Vector3();
  const projected = new THREE.Vector3();
  let angle = null;
  let lastState = null;
  let goUntil = 0;
  function clear() {
    arches.forEach(arch => { arch.visible = false; });
    hud?.classList.remove('show');
    rivals.forEach(el => el?.classList.remove('show'));
    mapSystem?.setRaceOverlay(null);
    angle = null;
    lastState = null;
    goUntil = 0;
  }
  function update(snapshot) {
    const overlay = raceOverlayData(snapshot);
    if (!overlay) { clear(); return; }
    mapSystem?.setRaceOverlay(snapshot);
    const camera = cameraSystem.camera;
    [overlay.next, overlay.preview].forEach((checkpoint, i) => {
      const arch = arches[i];
      arch.visible = Boolean(checkpoint);
      if (!checkpoint) return;
      arch.position.set(checkpoint.x, checkpoint.y + 0.08, checkpoint.z);
      arch.rotation.y = Math.atan2(checkpoint.dx, checkpoint.dz);
      arch.scale.set(checkpoint.halfWidth, checkpoint.height, checkpoint.halfWidth);
      arch.material = i === 0 && checkpoint === overlay.finish && snapshot.player.progress.passed >= snapshot.course.checkpoints.length * (snapshot.course.laps - 1) ? materials[2] : materials[i];
    });
    hud?.classList.add('show');
    if (progress) progress.textContent = `${snapshot.place}/3 · ${overlay.label}`;
    const now = performance.now();
    if (lastState === 'countdown' && snapshot.state === 'racing') goUntil = now + 700;
    lastState = snapshot.state;
    if (countdown) countdown.textContent = snapshot.state === 'countdown' ? (snapshot.countdown > 0 ? String(snapshot.countdown) : 'Go!') : (now < goUntil ? 'Go!' : '');
    if (camera && overlay.next && arrow) {
      camera.getWorldDirection(direction);
      const target = raceArrowAngle(snapshot.player.position, overlay.next, Math.atan2(direction.x, direction.z));
      angle = angle == null ? target : angle + Math.atan2(Math.sin(target - angle), Math.cos(target - angle)) * 0.18;
      arrow.style.transform = `rotate(${angle}rad)`;
    }
    // Projection is normalized to the renderer canvas, which can be letterboxed.
    const bounds = canvas?.getBoundingClientRect();
    rivals.forEach((el, i) => {
      const rival = snapshot.opponents[i];
      if (!el || !rival || rival.progress.finishedAt != null || !camera) { el?.classList.remove('show'); return; }
      projected.set(rival.position.x, rival.position.y + 3.4, rival.position.z).project(camera);
      const visible = projected.z >= -1 && projected.z <= 1 && Math.abs(projected.x) < 0.95 && Math.abs(projected.y) < 0.95;
      el.classList.toggle('show', visible);
      if (visible) {
        const left = bounds?.left ?? 0, top = bounds?.top ?? 0;
        const width = bounds?.width ?? window.innerWidth, height = bounds?.height ?? window.innerHeight;
        el.style.left = `${left + (projected.x + 1) * width / 2}px`;
        el.style.top = `${top + (1 - projected.y) * height / 2}px`;
      }
    });
  }
  function dispose() { clear(); arches.forEach(arch => scene.remove(arch)); geometry.dispose(); materials.forEach(material => material.dispose()); }
  return { update, clear, dispose };
}
