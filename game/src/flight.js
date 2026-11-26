// flight.js — the arcade flight model + mission state machine for Senja Express.
// Pure logic, no DOM, no three.js: the Node tests drive this file directly.
// Deterministic: fixed-step updates, seeded noise only, no Date.now anywhere.

import { clamp, lerp, fbm2 } from './rng.js';
import {
  WORLD_SEED, START_STRIP, END_STRIP, GATES, GATE_RADIUS,
  DROP_ZONES, PYLONS, PYLON_RADIUS, STORM, MISSION_STAGES,
  groundAt, stripAt, inStorm,
} from './world.js';

export const DT = 1 / 60;
export const STALL_SPEED = 22;      // m/s — below this the wing stops flying
export const ROTATE_SPEED = 30;     // m/s — fast enough to lift off
export const MAX_SPEED = 95;        // m/s at full throttle, level flight
export const START_FUEL = 100;

export function comboMult(combo) { return 1 + Math.min(combo, 6) * 0.25; }

export class Flight {
  constructor(seed = WORLD_SEED) {
    this.seed = seed;
    this.reset();
  }

  reset() {
    this.phase = 'takeoff';           // takeoff | fly | rollout | landed | crashed | done
    this.stage = 0;                   // index into MISSION_STAGES
    this.time = 0;
    this.pos = { x: 0, y: START_STRIP.y + 1.2, z: 1650 };
    this.heading = 0;                 // 0 = north (-Z), + turns right (east)
    this.pitch = 0;                   // radians, + climbs
    this.bank = 0;                    // radians, + banks right
    this.speed = 0;
    this.throttle = 0;
    this.vy = 0;
    this.fuel = START_FUEL;
    this.damage = 0;
    this.score = 0;
    this.combo = 0;
    this.bestCombo = 0;
    this.gates = GATES.map(() => 'pending');     // pending | passed | missed
    this.pylons = PYLONS.map(() => 'pending');
    this.drops = DROP_ZONES.map(() => 'pending'); // pending | scored
    this.cratesLeft = 2;
    this.crates = [];                 // falling cargo: {x,y,z,vx,vy,vz,zone}
    this.dropScores = [0, 0];
    this.events = [];                 // consumed by the renderer each frame
    this.crashReason = '';
    this.landingBonus = 0;
    this.airTime = 0;
    this.prevZ = this.pos.z;
    this.onGround = true;
    this.bounces = 0;
  }

  get stageInfo() { return MISSION_STAGES[this.stage]; }

  get gatesDone() { return this.gates.filter((g) => g !== 'pending').length; }
  get pylonsDone() { return this.pylons.filter((p) => p !== 'pending').length; }
  get dropsDone() { return this.drops.filter((d) => d !== 'pending').length; }

  event(type, text, points = 0) {
    this.events.push({ type, text, points, at: this.time });
  }

  addScore(base, label) {
    const mult = comboMult(this.combo);
    const pts = Math.round(base * mult);
    this.score += pts;
    this.event('score', label, pts);
    return pts;
  }

  // One fixed step. input: {pitch:-1..1, roll:-1..1, throttle:-1..1, brake:bool, drop:bool}
  step(input, dt = DT) {
    if (this.phase === 'crashed' || this.phase === 'done' || this.phase === 'landed') return;
    this.time += dt;
    const prevZ = this.pos.z;
    this.prevZ = prevZ;

    // --- throttle + fuel ---
    if (this.fuel > 0) {
      this.throttle = clamp(this.throttle + (input.throttle || 0) * 0.9 * dt, 0, 1);
    } else {
      this.throttle = 0;
    }
    this.fuel = Math.max(0, this.fuel - (0.10 + this.throttle * 0.45) * dt);

    // --- storm turbulence: deterministic wobble from sim time ---
    let turbPitch = 0, turbRoll = 0;
    if (inStorm(this.pos.z) && !this.onGround) {
      const t = this.time;
      turbPitch = fbm2(t * 0.9, 3.7, this.seed) * 0.35;
      turbRoll = fbm2(9.1, t * 1.1, this.seed) * 0.5;
    }

    // --- attitude targets from input ---
    const pitchIn = clamp(input.pitch || 0, -1, 1);
    const rollIn = clamp(input.roll || 0, -1, 1);
    const canFly = this.onGround ? this.speed > ROTATE_SPEED : true;
    const pitchTarget = canFly ? pitchIn * 0.55 + turbPitch : 0;
    const bankTarget = rollIn * 0.95 + turbRoll;
    const rate = this.onGround ? 2.2 : 5.0; // snappy bank reversals for the S-turns
    this.pitch = lerp(this.pitch, pitchTarget, Math.min(1, rate * dt));
    this.bank = lerp(this.bank, bankTarget, Math.min(1, 3.6 * dt));
    // Gentle auto-level when the stick is centred.
    if (Math.abs(rollIn) < 0.05) this.bank = lerp(this.bank, 0, Math.min(1, 0.5 * dt));

    // --- speed: thrust vs drag, gravity along the climb ---
    if (this.onGround) {
      const rolling = this.throttle * 16 - this.speed * 0.06 - (input.brake ? 14 : 0);
      this.speed = Math.max(0, this.speed + rolling * dt);
    } else {
      const target = this.throttle * MAX_SPEED;
      const pull = (target - this.speed) * 0.55;
      const gravity = -Math.sin(this.pitch) * 9.8 * 0.6;
      const brake = input.brake ? 22 : 0;
      this.speed = Math.max(0, this.speed + (pull + gravity - brake) * dt);
    }

    // --- heading from bank (coordinated turn): banking right turns right ---
    if (!this.onGround && this.speed > 5) {
      const yawRate = Math.tan(this.bank) * 9.8 / Math.max(this.speed, 20);
      this.heading += yawRate * dt;
    }

    // --- vertical speed: lift needs airspeed; below stall the nose drops ---
    const lift = clamp((this.speed - 16) / 26, 0.12, 1);
    this.vy = this.speed * Math.sin(this.pitch) * lift;
    if (!this.onGround && this.speed < STALL_SPEED) {
      this.vy -= (STALL_SPEED - this.speed) * 0.4;
      this.pitch = lerp(this.pitch, -0.18, Math.min(1, 1.5 * dt));
    }

    // --- move ---
    const fx = Math.sin(this.heading), fz = -Math.cos(this.heading);
    this.pos.x += fx * this.speed * dt;
    this.pos.z += fz * this.speed * dt;
    this.pos.y += this.vy * dt;
    if (this.onGround) this.pos.y = groundAt(this.pos.x, this.pos.z, this.seed) + 1.2;
    if (!this.onGround) this.airTime += dt;

    // --- liftoff ---
    if (this.onGround && this.speed > ROTATE_SPEED && this.pitch > 0.12) {
      this.onGround = false;
      this.phase = 'fly';
      this.event('info', 'AIRBORNE: canyon ahead, follow the gates');
      if (this.stage === 0) this.stage = 1;
    }

    // --- cargo drop (edge-triggered: one press / one cue releases one crate) ---
    if (input.drop && !this._dropSeen && this.cratesLeft > 0 && !this.onGround && this.phase === 'fly') {
      this.cratesLeft -= 1;
      this._dropSeen = true;
      // The crate leaves with a drag chute: it keeps 55% of forward speed.
      this.crates.push({
        x: this.pos.x, y: this.pos.y - 1, z: this.pos.z,
        vx: fx * this.speed * 0.55, vy: 0, vz: fz * this.speed * 0.55,
      });
      this.event('info', `CARGO AWAY: ${this.cratesLeft} crate${this.cratesLeft === 1 ? '' : 's'} left`);
    }
    if (!input.drop) this._dropSeen = false;

    this.updateCrates(dt);
    this.checkCrossings(prevZ);
    this.updateStages();
    this.checkGround();
  }

  updateCrates(dt) {
    for (const c of this.crates) {
      if (c.landed) continue;
      c.vy -= 9.8 * dt;
      c.x += c.vx * dt; c.z += c.vz * dt; c.y += c.vy * dt;
      const g = groundAt(c.x, c.z, this.seed);
      if (c.y <= g + 0.5) {
        c.landed = true;
        // Score against the best un-scored zone.
        let best = -1, bestD = Infinity;
        DROP_ZONES.forEach((zone, i) => {
          if (this.drops[i] !== 'pending') return;
          const d = Math.hypot(c.x - zone.x, c.z - zone.z);
          if (d < bestD) { bestD = d; best = i; }
        });
        if (best >= 0 && bestD < 20) {
          const pts = bestD < 6 ? 150 : bestD < 12 ? 100 : 50;
          this.drops[best] = 'scored';
          this.dropScores[best] = pts;
          this.combo += 1;
          this.bestCombo = Math.max(this.bestCombo, this.combo);
          this.addScore(pts, `${DROP_ZONES[best].name} DROP: ${bestD.toFixed(0)} m off target`);
          this.event('burst', DROP_ZONES[best].name, pts);
        } else {
          this.event('info', `Cargo missed the zone (${bestD.toFixed(0)} m off)`);
          this.combo = 0;
        }
      }
    }
  }

  checkCrossings(prevZ) {
    if (this.phase !== 'fly' || this.onGround) return;
    // Gates: crossing the gate's z-plane heading north.
    GATES.forEach((g, i) => {
      if (this.gates[i] !== 'pending') return;
      if (prevZ > g.z && this.pos.z <= g.z) {
        const d = Math.hypot(this.pos.x - g.x, this.pos.y - g.y);
        if (d < GATE_RADIUS) {
          this.gates[i] = 'passed';
          this.combo += 1;
          this.bestCombo = Math.max(this.bestCombo, this.combo);
          this.addScore(100, `GATE ${i + 1}/6: combo x${comboMult(this.combo).toFixed(2)}`);
          this.event('burst', 'gate', 100);
        } else {
          this.gates[i] = 'missed';
          this.combo = 0;
          this.event('info', `Gate ${i + 1} missed (${d.toFixed(0)} m off)`);
        }
      }
    });
    // Pylons: same plane-crossing test, horizontal distance only.
    PYLONS.forEach((p, i) => {
      if (this.pylons[i] !== 'pending') return;
      if (prevZ > p.z && this.pos.z <= p.z) {
        const d = Math.abs(this.pos.x - p.x);
        const inBand = this.pos.y > 18 && this.pos.y < 110;
        if (d < PYLON_RADIUS && inBand) {
          this.pylons[i] = 'passed';
          this.combo += 1;
          this.bestCombo = Math.max(this.bestCombo, this.combo);
          this.addScore(50, `PYLON ${i + 1}/8`);
          this.event('burst', 'pylon', 50);
        } else {
          this.pylons[i] = 'missed';
          this.combo = 0;
          this.event('info', `Pylon ${i + 1} missed`);
        }
      }
    });
  }

  updateStages() {
    if (this.stage === 1 && this.gatesDone === GATES.length) {
      this.stage = 2;
      this.event('info', 'GATE RUN CLEAR: drop cargo on the marked zones (X)');
    } else if (this.stage === 2 && (this.dropsDone === DROP_ZONES.length || this.pos.z < -700)) {
      this.stage = 3;
      this.event('info', 'SLALOM: weave the pylons, alternate sides');
    } else if (this.stage === 3 && this.pylonsDone === PYLONS.length) {
      this.stage = 4;
      this.event('info', 'STORM AHEAD: hold her steady, then land on the mesa');
    }
  }

  checkGround() {
    if (this.onGround) return;
    // Grace right after rotation only: a climbing aircraft is not landing,
    // but flying INTO rising ground while climbing is still a crash.
    if (this.airTime < 1.0) return;
    const g = groundAt(this.pos.x, this.pos.z, this.seed);
    if (this.pos.y > g + 1.2) return;
    const strip = stripAt(this.pos.x, this.pos.z);
    const soft = Math.abs(this.vy) < 4.5;
    const slow = this.speed < 48;
    if (strip && soft && slow) {
      // Touchdown. A banked arrival still lands (with a wing-strike scrape),
      // because the alternative — bouncing forever on the runway — is worse.
      this.pos.y = strip.y + 1.2;
      this.onGround = true;
      this.phase = 'rollout';
      if (Math.abs(this.bank) > 0.35) {
        this.damage += 15;
        this.event('info', `Wing strike on touchdown. Damage ${this.damage}%`);
      }
      this.event('info', 'TOUCHDOWN: rolling out');
      this.finishLanding();
      return;
    }
    if (soft && slow && strip) {
      // Hard-ish touchdown on the strip: bounce, take damage, keep flying.
      this.pos.y = g + 1.2;
      this.vy = Math.abs(this.vy) * 0.35;
      this.pitch = 0.1;
      this.damage += 25;
      this.bounces += 1;
      this.combo = 0;
      this.event('info', `HARD LANDING: bounce, damage ${this.damage}%`);
      if (this.damage >= 100) this.crash('airframe gave out');
      return;
    }
    this.crash(strip ? 'crashed on the runway' : (this.pos.y < 6 && Math.abs(this.pos.x) < 45 ? 'ditched in the river' : 'hit the canyon'));
  }

  finishLanding() {
    const softBonus = Math.abs(this.vy) < 2.5 ? 50 : 20;
    const lineBonus = Math.abs(this.pos.x - END_STRIP.x) < 5 ? 30 : 10;
    const timeBonus = Math.max(0, Math.round((300 - this.time) * 0.2));
    this.landingBonus = Math.min(200, 100 + softBonus + lineBonus + timeBonus);
    this.score += this.landingBonus;
    this.phase = 'done';
    this.event('score', `LANDED: bonus +${this.landingBonus}`, this.landingBonus);
    this.event('info', `SORTIE COMPLETE: score ${this.score} in ${this.time.toFixed(0)} s`);
  }

  crash(reason) {
    this.phase = 'crashed';
    this.crashReason = reason;
    this.event('info', `CRASHED: ${reason}`);
  }

  // Rollout after touchdown: decays speed until the sortie is done.
  rolloutStep(dt) {
    if (this.phase !== 'rollout') return;
    this.time += dt;
    this.speed = Math.max(0, this.speed - 16 * dt);
    const fx = Math.sin(this.heading), fz = -Math.cos(this.heading);
    this.pos.x += fx * this.speed * dt;
    this.pos.z += fz * this.speed * dt;
    this.pos.y = groundAt(this.pos.x, this.pos.z, this.seed) + 1.2;
    if (this.speed < 2) {
      this.phase = 'landed';
      this.event('info', 'Engines off. Sortie complete.');
    }
  }

  snapshot() {
    return {
      phase: this.phase, stage: this.stage, stageLabel: this.stageInfo.label,
      time: +this.time.toFixed(2),
      x: +this.pos.x.toFixed(1), y: +this.pos.y.toFixed(1), z: +this.pos.z.toFixed(1),
      heading: +this.heading.toFixed(3), pitch: +this.pitch.toFixed(3), bank: +this.bank.toFixed(3),
      speed: +this.speed.toFixed(1), speedKt: Math.round(this.speed * 1.944),
      throttle: +this.throttle.toFixed(2), vy: +this.vy.toFixed(1),
      fuel: +this.fuel.toFixed(1), damage: this.damage, score: this.score,
      combo: this.combo, comboMult: +comboMult(this.combo).toFixed(2),
      gates: this.gates.join(','), pylons: this.pylons.join(','),
      drops: this.drops.join(','), cratesLeft: this.cratesLeft,
      onGround: this.onGround, crashReason: this.crashReason,
      landingBonus: this.landingBonus,
    };
  }
}
