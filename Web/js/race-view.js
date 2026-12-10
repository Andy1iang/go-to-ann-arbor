import * as THREE from 'three/webgpu';
import { raceArrowAngle, raceOverlayData } from './race-presentation.js';

// Reusable neon domes; local X spans the road and local Y rises above it.
export function createRaceView({ scene, cameraSystem, mapSystem }) {
  const curve = new THREE.CatmullRomCurve3(
    Array.from({ length: 33 }, (_, i) => {
      const a = Math.PI * i / 32;
      return new THREE.Vector3(Math.cos(a), Math.sin(a), 0);
    }), false);
  // A broad blue halo, a thick blue tube and a bright inner filament make the
  // gates readable without depending on the optional scene bloom effect.
  const geometries = [0.12, 0.045, 0.016].map(radius => new THREE.TubeGeometry(curve, 64, radius, 8, false));
  const materials = [];
  const arches = [1, 0.28].map((strength, index) => {
    const arch = new THREE.Group();
    arch.name = index ? 'RaceCheckpointPreview' : 'RaceCheckpoint';
    [0x007bff, 0x16b6ff, 0xa6efff].forEach((color, layer) => {
      const material = new THREE.MeshBasicNodeMaterial({
        color, transparent: true, opacity: (layer === 0 ? 0.3 : 1) * strength,
        depthWrite: false, fog: false, toneMapped: false,
        blending: layer === 0 ? THREE.AdditiveBlending : THREE.NormalBlending,
      });
      materials.push(material);
      const mesh = new THREE.Mesh(geometries[layer], material);
      mesh.frustumCulled = false;
      mesh.renderOrder = 20 + layer;
      arch.add(mesh);
    });
    arch.visible = false;
    scene.add(arch);
    return arch;
  });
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
      arch.position.set(checkpoint.x, checkpoint.y + 0.2, checkpoint.z);
      arch.rotation.y = Math.atan2(checkpoint.dx, checkpoint.dz);
      arch.scale.set(checkpoint.halfWidth, checkpoint.height, checkpoint.halfWidth);
      // main.js freezes automatic scene transforms and updates dynamic roots
      // explicitly. These gates are created later and must update themselves.
      arch.updateMatrixWorld(true);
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
  function dispose() { clear(); arches.forEach(arch => scene.remove(arch)); geometries.forEach(geometry => geometry.dispose()); materials.forEach(material => material.dispose()); }
  return { update, clear, dispose };
}
