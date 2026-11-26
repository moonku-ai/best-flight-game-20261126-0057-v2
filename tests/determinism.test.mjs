// determinism.test.mjs — Node tests for the pure Senja Express logic.
// Run: node --test tests/determinism.test.mjs
// No browser, no three.js: flight.js + world.js + autopilot.js only.

import test from 'node:test';
import assert from 'node:assert/strict';
import { mulberry32, valueNoise2 } from '../game/src/rng.js';
import { heightAt, groundAt, START_STRIP, END_STRIP, GATES, DROP_ZONES, PYLONS } from '../game/src/world.js';
import { Flight, DT } from '../game/src/flight.js';
import { autopilotInput } from '../game/src/autopilot.js';

const idle = { pitch: 0, roll: 0, throttle: 0, brake: false, drop: false };

test('rng is deterministic', () => {
  const a = mulberry32(7), b = mulberry32(7);
  for (let i = 0; i < 100; i++) assert.equal(a(), b());
  assert.equal(valueNoise2(3.5, -2.25, 7), valueNoise2(3.5, -2.25, 7));
});

test('terrain: strips are flat at their design heights', () => {
  assert.ok(Math.abs(heightAt(0, 1500) - START_STRIP.y) < 1.5, `start strip h=${heightAt(0, 1500)}`);
  assert.ok(Math.abs(heightAt(0, -1850) - END_STRIP.y) < 3, `end strip h=${heightAt(0, -1850)}`);
  assert.ok(heightAt(0, 0) < 12, `river floor h=${heightAt(0, 0)}`);
  assert.ok(heightAt(500, 0) > 100, `canyon wall h=${heightAt(500, 0)}`);
  // Gates and pylons fly above the ground.
  for (const g of GATES) assert.ok(g.y > groundAt(g.x, g.z) + 25, `gate at ${g.z} too low`);
  for (const p of PYLONS) assert.ok(groundAt(p.x, p.z) < 60, `pylon ground ${groundAt(p.x, p.z)}`);
});

test('takeoff: full throttle + pull lifts off within 12 s', () => {
  const f = new Flight(7);
  let airborneAt = -1;
  for (let i = 0; i < 12 * 60; i++) {
    f.step({ pitch: f.speed > 34 ? 0.8 : 0, roll: 0, throttle: 1, brake: false, drop: false }, DT);
    if (f.phase === 'fly') { airborneAt = f.time; break; }
  }
  assert.ok(airborneAt > 0, 'never got airborne');
  assert.ok(airborneAt < 12, `airborne at ${airborneAt}s`);
  assert.ok(f.speed > 30, `liftoff speed ${f.speed}`);
});

test('gate pass: flying through a gate scores it', () => {
  const f = new Flight(7);
  f.pos = { x: 40, y: 72, z: 1160 };
  f.heading = 0; f.speed = 60; f.throttle = 0.7;
  f.onGround = false; f.phase = 'fly'; f.stage = 1;
  for (let i = 0; i < 60; i++) f.step(idle, DT);
  assert.equal(f.gates[0], 'passed');
  assert.ok(f.score >= 100, `score ${f.score}`);
  assert.equal(f.combo, 1);
});

test('gate miss: flying wide of a gate marks it missed and breaks the combo', () => {
  const f = new Flight(7);
  f.pos = { x: 120, y: 72, z: 1160 };
  f.heading = 0; f.speed = 60; f.throttle = 0.7;
  f.onGround = false; f.phase = 'fly'; f.stage = 1;
  f.combo = 3;
  for (let i = 0; i < 60; i++) f.step(idle, DT);
  assert.equal(f.gates[0], 'missed');
  assert.equal(f.combo, 0);
});

test('crash: holding the nose down into the canyon ends the sortie', () => {
  const f = new Flight(7);
  f.pos = { x: 0, y: 120, z: 500 };
  f.heading = 0; f.pitch = -0.5; f.speed = 70; f.throttle = 0.5;
  f.onGround = false; f.phase = 'fly'; f.stage = 1;
  const dive = { pitch: -1, roll: 0, throttle: 0, brake: false, drop: false };
  for (let i = 0; i < 20 * 60 && f.phase !== 'crashed'; i++) f.step(dive, DT);
  assert.equal(f.phase, 'crashed');
  assert.ok(f.crashReason.length > 0);
});

test('landing: a gentle touchdown on the mesa strip completes the sortie', () => {
  const f = new Flight(7);
  f.pos = { x: 0, y: 120, z: -1500 };
  f.heading = 0; f.pitch = -0.08; f.speed = 42; f.throttle = 0.3;
  f.onGround = false; f.phase = 'fly'; f.stage = 4;
  f.gates = f.gates.map(() => 'passed');
  f.pylons = f.pylons.map(() => 'passed');
  f.drops = f.drops.map(() => 'scored');
  for (let i = 0; i < 60 * 60 && f.phase !== 'done'; i++) {
    const inp = autopilotInput(f);
    f.step(inp, DT);
    if (f.phase === 'rollout') f.rolloutStep(DT);
  }
  assert.equal(f.phase, 'done', `phase=${f.phase} y=${f.pos.y} z=${f.pos.z} speed=${f.speed}`);
  assert.ok(f.landingBonus > 0, `landing bonus ${f.landingBonus}`);
});

test('full sortie: the autopilot completes every stage', { timeout: 60000 }, () => {
  const f = new Flight(7);
  let steps = 0;
  for (; steps < 8 * 60 * 60 && f.phase !== 'done' && f.phase !== 'crashed'; steps++) {
    const inp = autopilotInput(f);
    f.step(inp, DT);
    if (f.phase === 'rollout') f.rolloutStep(DT);
  }
  const s = f.snapshot();
  assert.equal(f.phase, 'done', `phase=${f.phase} stage=${f.stage} gates=${s.gates} pylons=${s.pylons} drops=${s.drops} score=${f.score} time=${f.time.toFixed(0)}s fuel=${f.fuel.toFixed(0)}`);
  assert.ok(f.score > 900, `score ${f.score} — sortie too unrewarding`);
  assert.ok(f.time < 420, `sortie took ${f.time.toFixed(0)}s — too long`);
  assert.ok(f.fuel > 0, 'ran out of fuel');
});

test('determinism: the same scripted run reproduces the same state', () => {
  function run() {
    const f = new Flight(7);
    for (let i = 0; i < 60 * 60; i++) {
      f.step(autopilotInput(f), DT);
      if (f.phase === 'rollout') f.rolloutStep(DT);
      if (f.phase === 'done' || f.phase === 'crashed') break;
    }
    return JSON.stringify(f.snapshot());
  }
  assert.equal(run(), run());
});

test('drop scoring: a crate on target scores the zone', () => {
  const f = new Flight(7);
  // Release 58 m south of the barge: the crate keeps 55% of 30 m/s forward
  // speed and falls ~3.5 s, landing on the zone.
  f.pos = { x: 0, y: 60, z: -244 };
  f.heading = 0; f.speed = 30; f.throttle = 0.4;
  f.onGround = false; f.phase = 'fly'; f.stage = 2;
  f.gates = f.gates.map(() => 'passed');
  // Release directly above the barge approach line and let it fall.
  f.step({ pitch: 0, roll: 0, throttle: 0, brake: false, drop: true }, DT);
  assert.equal(f.crates.length, 1);
  for (let i = 0; i < 15 * 60 && f.drops[0] === 'pending'; i++) f.step(idle, DT);
  assert.equal(f.drops[0], 'scored', `crate landed, drops=${f.drops}`);
  assert.ok(f.dropScores[0] > 0);
});
