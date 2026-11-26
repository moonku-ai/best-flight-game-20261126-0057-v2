// shots.js — deterministic screenshot poses for Senja Express.
// Each pose puts the flight model in a known state (same seed, same pose,
// same pixels) and returns a short label for the screenshot filename.
// Poses run a few settled steps so the aircraft attitude is stable.

import { DT } from './flight.js';
import { GATES, PYLONS, DROP_ZONES } from './world.js';

function settle(flight, steps, input) {
  const idle = { pitch: 0, roll: 0, throttle: 0, brake: false, drop: false };
  for (let i = 0; i < steps; i++) flight.step(input || idle, DT);
}

export function applyShot(name, flight) {
  const f = flight;
  f.reset();
  const cruise = { pitch: 0.06, roll: 0, throttle: 0, brake: false, drop: false };
  switch (name) {
    case 'start': {
      // On the south runway at dusk, engines spooling, canyon ahead.
      f.throttle = 0.55;
      settle(f, 120, { pitch: 0, roll: 0, throttle: 1, brake: false, drop: false });
      return { camera: 'chase', label: 'departure' };
    }
    case 'play': {
      // Mid gate-run: first gate cleared, diving for gate 2, combo live.
      f.pos = { x: 10, y: 74, z: 1060 };
      f.heading = 0.06; f.pitch = 0.02; f.bank = 0.1;
      f.speed = 62; f.throttle = 0.68;
      f.onGround = false; f.phase = 'fly'; f.stage = 1;
      f.gates[0] = 'passed'; f.combo = 1; f.bestCombo = 1; f.score = 100;
      f.fuel = 88;
      settle(f, 45, cruise);
      return { camera: 'chase', label: 'gate-run' };
    }
    case 'drop': {
      // Approaching the river barge with a crate ready; DROP NOW cue live.
      f.pos = { x: -8, y: 66, z: -100 };
      f.heading = 0; f.pitch = 0; f.bank = 0;
      f.speed = 58; f.throttle = 0.6;
      f.onGround = false; f.phase = 'fly'; f.stage = 2;
      f.gates = f.gates.map(() => 'passed');
      f.combo = 6; f.bestCombo = 6; f.score = 650;
      f.fuel = 70;
      settle(f, 30, cruise);
      return { camera: 'chase', label: 'supply-drop' };
    }
    case 'storm': {
      // Inside the storm band, rain lashing, mesa strip lights ahead.
      f.pos = { x: 25, y: 105, z: -1690 };
      f.heading = -0.05; f.pitch = -0.04; f.bank = 0.12;
      f.speed = 66; f.throttle = 0.72;
      f.onGround = false; f.phase = 'fly'; f.stage = 4;
      f.gates = f.gates.map(() => 'passed');
      f.pylons = f.pylons.map(() => 'passed');
      f.drops = f.drops.map(() => 'scored');
      f.combo = 8; f.bestCombo = 8; f.score = 1450;
      f.fuel = 42;
      settle(f, 30, cruise);
      return { camera: 'chase', label: 'storm' };
    }
    case 'end':
    default: {
      // Just past the storm, over the mesa strip threshold, gear down.
      f.pos = { x: 4, y: 100, z: -1760 };
      f.heading = 0; f.pitch = -0.06; f.bank = 0;
      f.speed = 44; f.throttle = 0.35;
      f.onGround = false; f.phase = 'fly'; f.stage = 4;
      f.gates = f.gates.map(() => 'passed');
      f.pylons = f.pylons.map(() => 'passed');
      f.drops = f.drops.map(() => 'scored');
      f.combo = 8; f.bestCombo = 8; f.score = 1450;
      f.fuel = 30;
      settle(f, 45, { pitch: -0.05, roll: 0, throttle: 0, brake: false, drop: false });
      return { camera: 'chase', label: 'final-approach' };
    }
  }
}

export const SHOT_NAMES = ['start', 'play', 'drop', 'storm', 'end'];
