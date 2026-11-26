// autopilot.js — a simple scripted pilot for Senja Express.
// Pure logic (no DOM): steers toward the current objective, releases cargo
// when the predicted impact lands in a drop zone, and lands on the mesa.
// Used by the Node determinism tests AND by the browser playtest hook
// (window.G.auto), so the same pilot proves the sortie is completable.
// Speeds are kept low on the technical sections: at 40+ m/s the turn radius
// is wider than the gate spacing, so the pilot flies the gates at ~42 m/s
// and the slalom at ~36 m/s, and aims past each gate toward the next one
// (lead turn) instead of chasing the gate centre.

import { clamp } from './rng.js';
import { GATES, DROP_ZONES, PYLONS, END_STRIP, groundAt, stripAt } from './world.js';

function wrapAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function predictImpact(flight) {
  const p = flight.pos;
  const fx = Math.sin(flight.heading), fz = -Math.cos(flight.heading);
  const vx = fx * flight.speed * 0.55, vz = fz * flight.speed * 0.55;
  const fall = Math.max(0, p.y - groundAt(p.x, p.z) - 1);
  const t = Math.sqrt((2 * fall) / 9.8);
  return { x: p.x + vx * t, z: p.z + vz * t };
}

// Aim 100 m past `point` toward `next` so the turn starts before the gate.
function leadTarget(point, next) {
  const dx = next.x - point.x, dz = next.z - point.z;
  const len = Math.hypot(dx, dz) || 1;
  return { x: point.x + (dx / len) * 100, y: point.y, z: point.z + (dz / len) * 100 };
}

export function autopilotInput(flight) {
  const p = flight.pos;
  let target = { x: 0, y: 70, z: 1200 };
  let throttle = 0.7;
  let drop = false;
  let brake = false;

  if (flight.phase === 'rollout' || flight.phase === 'landed') {
    return { pitch: 0, roll: 0, throttle: -1, brake: true, drop: false };
  }
  if (flight.stage === 0) {
    target = { x: 0, y: 80, z: 1100 };
    throttle = 1;
  } else if (flight.stage === 1) {
    const i = flight.gates.findIndex((g) => g === 'pending');
    if (i >= 0) target = { x: GATES[i].x, y: GATES[i].y, z: GATES[i].z };
    throttle = 0.34; // ~32 m/s: tight enough to make the S-turns between gates
  } else if (flight.stage === 2) {
    const i = flight.drops.findIndex((d) => d === 'pending');
    if (i >= 0) {
      const zone = DROP_ZONES[i];
      if (p.z < zone.z - 30) {
        // Overshot the zone — do not chase back into the canyon wall.
        // Re-centre and fly on; the zone is lost.
        target = { x: 0, y: 70, z: -720 };
      } else if (p.z > zone.z + 300) {
        // Line up first: approach along the zone's x-line from the south.
        target = { x: zone.x, y: zone.y + 62, z: zone.z + 300 };
      } else {
        // On the run-in: fly straight at the zone; the release cue
        // (predicted impact) times the drop.
        target = { x: zone.x, y: zone.y + 62, z: zone.z };
        const imp = predictImpact(flight);
        const d = Math.hypot(imp.x - zone.x, imp.z - zone.z);
        // The prediction is exact (same ballistics as the crate), so a tight
        // window scores 100-150 instead of 50.
        if (d < 12 && flight.cratesLeft > 0 && !flight.onGround) drop = true;
      }
    } else {
      target = { x: 0, y: 70, z: -720 };
    }
    throttle = 0.4; // slower for the drop run-ins
  } else if (flight.stage === 3) {
    const i = flight.pylons.findIndex((s) => s === 'pending');
    if (i >= 0) {
      const pylon = PYLONS[i];
      if (p.z > -800) {
        // Line up first: come back to the centreline after the plaza drop.
        target = { x: 0, y: 65, z: -900 };
      } else if (i >= 6) {
        // Last two pylons: pre-centre and pre-climb for the mesa approach —
        // aim halfway to the centreline and 50 m past the pylon so the
        // aircraft exits the slalom lined up instead of mid-turn.
        target = { x: pylon.x * 0.5, y: 85, z: pylon.z - 50 };
      } else {
        // Lead toward the midpoint with the next pylon once close: it
        // flattens the S so the plane does not overshoot each side.
        const next = i + 1 < PYLONS.length ? PYLONS[i + 1] : { x: 0, y: 60, z: -1750 };
        const dist = Math.hypot(pylon.x - p.x, pylon.z - p.z);
        target = dist < 80
          ? { x: (pylon.x + next.x) / 2, y: 60, z: (pylon.z + next.z) / 2 }
          : { x: pylon.x, y: 60, z: pylon.z };
      }
    }
    throttle = 0.32; // ~30 m/s for the weave
  } else {
    // Stage 4: descend onto the mesa strip on a glide slope, aiming at the
    // strip centre so the approach is a straight centreline run.
    const distToStrip = p.z - END_STRIP.zMax; // >0 while approaching from the south
    const overStrip = distToStrip < 0;
    if (p.z < END_STRIP.zMin + 30 && !flight.onGround) {
      // Past the usable runway while still airborne: go around.
      target = { x: 0, y: 150, z: -1500 };
      throttle = 0.8;
    } else if (p.z < END_STRIP.zMin - 60) {
      // Overshot: go around — climb out south and re-approach.
      target = { x: 0, y: 150, z: -1500 };
      throttle = 0.8;
    } else {
      // Over the strip, aim just BELOW runway level so the wheels settle
      // onto it instead of floating past; before the threshold, ride the
      // glide slope (1.5 m over the threshold, rising 0.12 m per metre out).
      const rw = END_STRIP.y;
      const glideY = overStrip ? rw - 0.5 : rw + 1.5 + Math.max(0, distToStrip - 100) * 0.12;
      // Never descend into the mesa face: stay 25 m above the ground 100 m
      // ahead — unless that ground is the runway itself (flat, safe).
      const aheadStrip = stripAt(p.x, p.z - 100);
      const aheadG = groundAt(p.x, p.z - 100);
      const floor = overStrip ? rw - 0.5 : aheadStrip ? rw + 1.5 : aheadG + 25;
      // Keep the aim point ahead of the aircraft: a target that falls behind
      // the nose flips the heading and banks the plane off the runway.
      const tz = Math.min((END_STRIP.zMin + END_STRIP.zMax) / 2, p.z - 200);
      target = { x: 0, y: Math.max(glideY, Math.min(floor, 135)), z: tz };
      throttle = distToStrip > 400 ? 0.55 : 0.25;
      if (flight.speed < 38) throttle = 0.6;
      if (distToStrip < 120 && flight.speed > 46) brake = true;
    }
  }

  const desiredHeading = Math.atan2(target.x - p.x, -(target.z - p.z));
  const err = wrapAngle(desiredHeading - flight.heading);
  // Target behind us: slow right down and turn hard — a slow tight turn
  // re-aligns in ~200 m instead of spiralling away at cruise speed.
  let roll = clamp(err * 2.5, -1, 1);
  if (Math.abs(err) > 2.0) { throttle = 0.25; brake = true; }
  // Airbrake in hard turns: slower means a tighter turn radius.
  if (Math.abs(err) > 0.8) brake = true;
  let pitch;
  if (flight.onGround) {
    pitch = flight.speed > 30 ? 0.8 : 0;
  } else {
    pitch = clamp((target.y - p.y) * 0.05 - flight.vy * 0.05, -1, 1);
  }
  if (!flight.onGround && flight.speed < 30) throttle = 1; // near stall: power out
  return { pitch, roll, throttle: throttle - flight.throttle > 0 ? 1 : -1, brake, drop };
}
