// world.js — the canyon world of Senja Express, as pure data + math.
// No three.js here: heightAt() and the mission layout are shared by the game
// and by the Node determinism tests. Units are metres. North is -Z.
// The sortie flies from the south strip (z = +1500) to the mesa strip (z = -1850).

import { fbm2, smooth01, clamp, lerp } from './rng.js';

export const WORLD_SEED = 7;

// Runway strips: flat ground the aircraft can roll and land on.
export const START_STRIP = { x: 0, y: 32, zMin: 1300, zMax: 1700, halfWidth: 14 };
export const END_STRIP = { x: 0, y: 72, zMin: -1950, zMax: -1750, halfWidth: 18 };

// Six glowing gates down the canyon (gate run, stage 2).
export const GATES = [
  { x: 35, y: 72, z: 1150 },
  { x: -45, y: 62, z: 930 },
  { x: 40, y: 82, z: 710 },
  { x: -35, y: 66, z: 490 },
  { x: 45, y: 76, z: 270 },
  { x: -25, y: 72, z: 50 },
];
export const GATE_RADIUS = 12;

// Two supply-drop zones (stage 3): a barge on the river, a plaza in the cliff town.
export const DROP_ZONES = [
  { x: 0, y: 4, z: -300, name: 'BARGE', radius: 12 },
  { x: 130, y: 50, z: -650, name: 'PLAZA', radius: 12 },
];

// Eight slalom pylons through the narrow gorge (stage 4).
// Gentle weave (±15 m, 100 m apart). The first pylon sits 250 m past the
// stage-3 entry so the pilot can line up after the plaza drop.
export const PYLONS = [];
for (let i = 0; i < 8; i++) {
  PYLONS.push({ x: i % 2 === 0 ? 15 : -15, y: 60, z: -950 - i * 100 });
}
export const PYLON_RADIUS = 15;

// Storm band (stage 5): turbulence + rain + low visibility between these z values.
// Ends 10 m before the mesa strip threshold so the runway is clear air.
export const STORM = { zNear: -1660, zFar: -1740 };

export const MISSION_STAGES = [
  { id: 'takeoff', label: 'TAKEOFF', hint: 'Full throttle. Rotate at 70 kt' },
  { id: 'gates', label: 'GATE RUN', hint: 'Fly through all 6 glowing gates' },
  { id: 'drop', label: 'SUPPLY DROP', hint: 'Press X over a drop zone to release cargo' },
  { id: 'slalom', label: 'SLALOM', hint: 'Weave the 8 pylons. Alternate sides' },
  { id: 'storm', label: 'STORM + LANDING', hint: 'Ride out the storm, land on the mesa strip' },
];

// Terrain height at (x, z). Deterministic: same seed, same mountain.
export function heightAt(x, z, seed = WORLD_SEED) {
  const ax = Math.abs(x);
  // Rolling highlands away from the canyon.
  let h = 34 + fbm2(x * 0.004, z * 0.004, seed) * 42;
  // River channel: the ground sinks toward the water at the canyon floor.
  const channel = 1 - smooth01(ax / 95);
  h = lerp(h, 2, channel * 0.92);
  // Canyon walls: steep rise once you leave the river corridor.
  const wall = smooth01((ax - 130) / 220);
  h += wall * 125;
  // Extra ridge noise on the walls so the silhouette is not a smooth ramp.
  h += wall * fbm2(x * 0.012 + 40, z * 0.012, seed + 7) * 26;
  // North mesa: the whole world flattens onto a high plateau for the landing strip.
  // Kept at 72 m (not higher) so the mesa face stays climbable from the
  // slalom exit altitude: a taller face would be a wall the aircraft cannot
  // outclimb in the 130 m the blend spans.
  const mesa = smooth01((-z - 1620) / 130);
  h = lerp(h, 72 + fbm2(x * 0.01, z * 0.01, seed + 13) * 4, mesa);
  // South strip: flatten a pad for the departure runway.
  const padX = 1 - smooth01((ax - 60) / 90);
  const padZ = smooth01((z - 1240) / 60) * (1 - smooth01((z - 1700) / 60));
  h = lerp(h, START_STRIP.y, padX * padZ * 0.96);
  // East cliff town shelf: a flat ledge for the plaza drop zone.
  const townX = 1 - smooth01((Math.abs(x - 130) - 40) / 60);
  const townZ = 1 - smooth01((Math.abs(z + 650) - 90) / 80);
  h = lerp(h, DROP_ZONES[1].y, townX * townZ * 0.9);
  return Math.max(0, h);
}

// Is (x, z) on a runway strip? Returns the strip or null.
export function stripAt(x, z) {
  for (const s of [START_STRIP, END_STRIP]) {
    if (Math.abs(x - s.x) <= s.halfWidth && z >= s.zMin && z <= s.zMax) return s;
  }
  return null;
}

// Ground height the aircraft actually stands on (runway pads are flat).
export function groundAt(x, z, seed = WORLD_SEED) {
  const s = stripAt(x, z);
  return s ? s.y : heightAt(x, z, seed);
}

export function inStorm(z) { return z <= STORM.zNear && z >= STORM.zFar; }
export function clampNum(v, lo, hi) { return clamp(v, lo, hi); }
