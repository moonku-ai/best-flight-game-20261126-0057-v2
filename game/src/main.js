// main.js — bootstrap + game loop for Senja Express: Canyon Courier.
// Fixed-step simulation (1/60 s) decoupled from rendering; every visual
// (sky, clouds, particles, storm) reads simulation time, never wall time,
// so a ?shot= pose renders the same frame on every run.

import * as THREE from 'three';
import { Flight, DT } from './flight.js';
import { WORLD_SEED, inStorm, groundAt } from './world.js';
import { createSky } from './sky.js';
import { buildCanyon } from './canyon.js';
import { buildPlane } from './plane.js';
import { buildMissions } from './missions.js';
import { buildParticles } from './particles.js';
import { buildHud } from './hud.js';
import { buildSound } from './sound.js';
import { buildInput } from './input.js';
import { applyShot } from './shots.js';
import { autopilotInput } from './autopilot.js';

const params = new URLSearchParams(location.search);
const SEED = parseInt(params.get('seed') || '7', 10) || 7;

const flight = new Flight(SEED);
const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0x2a1e33, 0.0016);

const camera = new THREE.PerspectiveCamera(62, innerWidth / innerHeight, 0.5, 9000);
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
document.getElementById('game').appendChild(renderer.domElement);

const sky = createSky(scene);
const canyon = buildCanyon(scene, SEED);
const plane = buildPlane(scene);
const missions = buildMissions(scene, flight);
const particles = buildParticles(scene, flight, SEED);
const hud = buildHud(flight);
const sound = buildSound();
const input = buildInput(() => sound.unlock());

let cameraMode = 'chase'; // chase | cockpit | wing
let paused = false;
let autoPilot = false;
let simTime = 0;
let camPos = new THREE.Vector3(0, 40, 1680);
let camLook = new THREE.Vector3(0, 36, 1500);
let lastCamToggle = -99, lastPauseToggle = -99, lastMuteToggle = -99, lastRestart = -99;

const clock = new THREE.Clock();
let acc = 0;

function drainEvents() {
  for (const ev of flight.events) {
    if (ev.type === 'score') {
      hud.showBanner(`${ev.text}  +${ev.points}`);
      hud.pushFeed(`${ev.text}  +${ev.points}`, 'good');
      sound.chime();
      const p = flight.pos;
      if (ev.text.startsWith('GATE') || ev.text.startsWith('PYLON')) {
        particles.spawnBurst(p.x, p.y, p.z, ev.text.startsWith('GATE') ? 0xffc46b : 0x7db4ff, 90, 26);
      } else if (ev.text.includes('DROP')) {
        particles.spawnBurst(p.x, p.y - 2, p.z, 0x22ff88, 110, 22);
      }
    } else if (ev.type === 'burst') {
      // Visual-only burst already handled by the score event.
    } else if (ev.type === 'info') {
      hud.pushFeed(ev.text);
      if (ev.text.startsWith('AIRBORNE') || ev.text.startsWith('GATE RUN CLEAR')
        || ev.text.startsWith('SLALOM') || ev.text.startsWith('STORM AHEAD')) {
        hud.showBanner(ev.text);
      }
      if (ev.text.startsWith('TOUCHDOWN')) { sound.thud(); particles.spawnDust(flight.pos.x, flight.pos.y, flight.pos.z, 80); }
      if (ev.text.startsWith('CRASHED')) sound.crash();
      if (ev.text.startsWith('SORTIE COMPLETE')) sound.fanfare();
    }
  }
  flight.events.length = 0;
}

function updateCamera(dt) {
  const p = flight.pos;
  const fx = Math.sin(flight.heading), fz = -Math.cos(flight.heading);
  const rx = Math.cos(flight.heading), rz = Math.sin(flight.heading);
  let targetPos, targetLook;
  if (cameraMode === 'cockpit') {
    // Nose camera, ahead of the prop arc: a clean forward view with the
    // nose at the bottom edge; inside the arc the prop fills the frame.
    targetPos = new THREE.Vector3(p.x + fx * 4.5, p.y + 1.0, p.z + fz * 4.5);
    targetLook = new THREE.Vector3(p.x + fx * 120 - Math.sin(flight.pitch) * 0, p.y + Math.sin(flight.pitch) * 120 - 4, p.z + fz * 120);
    // Look slightly down with pitch so the horizon reads.
    targetLook.y = p.y + Math.tan(flight.pitch) * 120;
  } else if (cameraMode === 'wing') {
    targetPos = new THREE.Vector3(p.x + rx * 9 - fx * 2, p.y + 2.5, p.z + rz * 9 - fz * 2);
    targetLook = new THREE.Vector3(p.x + fx * 60, p.y - 2, p.z + fz * 60);
  } else {
    const back = 26 + flight.speed * 0.12;
    const up = 8 + flight.speed * 0.03;
    targetPos = new THREE.Vector3(p.x - fx * back + rx * flight.bank * 4, p.y + up, p.z - fz * back + rz * flight.bank * 4);
    targetLook = new THREE.Vector3(p.x + fx * 30, p.y + Math.sin(flight.pitch) * 18, p.z + fz * 30);
  }
  // Snap on big jumps (shot poses, restarts); ease otherwise.
  // The look target must snap with the position: lerping it from the old
  // pose leaves the camera facing backwards for the first second.
  const snap = camPos.distanceTo(targetPos) > 80;
  const k = snap ? 1 : Math.min(1, dt * 7);
  camPos.lerp(targetPos, k);
  camLook.lerp(targetLook, snap ? 1 : Math.min(1, dt * 9));
  camera.position.copy(camPos);
  camera.lookAt(camLook);
  // Storm closes the visibility in.
  const targetFog = inStorm(p.z) ? 0.0055 : 0.0016;
  scene.fog.density += (targetFog - scene.fog.density) * Math.min(1, dt * 1.5);
}

function frame(dt) {
  // Input is polled even while paused so P can resume the game.
  const ctl = autoPilot ? autopilotInput(flight) : input.poll();
  if (ctl.pause && simTime - lastPauseToggle > 0.3) {
    paused = !paused; lastPauseToggle = simTime;
    if (paused) hud.showBanner('PAUSED: press P to resume');
  }
  if (!paused) {
    // Edge-triggered toggles (debounced by sim time).
    if (ctl.camera && simTime - lastCamToggle > 0.3) {
      cameraMode = cameraMode === 'chase' ? 'cockpit' : cameraMode === 'cockpit' ? 'wing' : 'chase';
      lastCamToggle = simTime;
      hud.pushFeed(`Camera: ${cameraMode.toUpperCase()} (C)`);
    }
    if (ctl.mute && simTime - lastMuteToggle > 0.3) {
      sound.setMuted(!sound.isMuted()); lastMuteToggle = simTime;
    }
    if (ctl.restart && simTime - lastRestart > 0.3) {
      flight.reset(); lastRestart = simTime;
      hud.showBanner('SORTIE RESET: full throttle to take off');
    }
    flight._rollIn = ctl.roll;
    flight._pitchIn = ctl.pitch;
    if (ctl.drop) flight._lastDropAt = simTime;
    if (flight.phase === 'rollout') flight.rolloutStep(dt);
    else flight.step(ctl, dt);
    simTime = flight.time;
    drainEvents();
  }
  plane.sync(flight, dt, simTime);
  sky.update(simTime, flight.pos);
  canyon.update(simTime);
  missions.update(simTime, dt);
  particles.update(simTime, dt);
  updateCamera(dt);
  sound.update(flight);
  hud.update();
  renderer.render(scene, camera);
}

function loop() {
  const dt = Math.min(clock.getDelta(), 0.1);
  acc += dt;
  let n = 0;
  while (acc >= DT && n < 5) {
    frame(DT);
    acc -= DT;
    n += 1;
  }
  if (n === 5) acc = 0; // drop backlog after a hitch; sim stays real-time
}

// --- debug hooks (guizang pattern): step frames, read state, jump to a pose ---
window.G = {
  flight,
  step(n = 60, dt = DT) { for (let i = 0; i < n; i++) frame(dt); },
  state: () => flight.snapshot(),
  reset() { flight.reset(); simTime = 0; },
  shot(name) { return applyShot(name, flight); },
  auto(v) { autoPilot = !!v; return autoPilot; },
  camera: (m) => { cameraMode = m; },
  get cameraMode() { return cameraMode; },
  get paused() { return paused; },
  resume() { paused = false; },
};

window.__scene = scene;
window.__camera = camera;

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

// --- ?shot= pose: deterministic screenshot setup ---
const shotName = params.get('shot');
if (shotName) {
  const { camera: cam } = applyShot(shotName, flight);
  cameraMode = cam || 'chase';
  simTime = flight.time;
  // Settle a few rendered frames so clouds/particles match the sim state.
  for (let i = 0; i < 10; i++) frame(DT);
  window.__shotReady = true;
  document.title = `Senja Express: ${shotName}`;
} else {
  hud.showBanner('SENJA EXPRESS: full throttle (W), rotate at 70 kt');
  hud.pushFeed('Take off from the south strip, fly the canyon north');
}
window.__gameReady = true;

renderer.setAnimationLoop(() => {
  if (!shotName) loop();
  else renderer.render(scene, camera); // frozen pose: render only, sim paused
});
