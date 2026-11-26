// particles.js — GPU particle systems for Senja Express.
// One THREE.Points pool per effect, positions updated on the CPU each frame:
// wingtip contrail, gate-pass bursts, storm rain and landing dust.
// All motion is driven by simulation time so ?shot= poses stay reproducible.

import * as THREE from 'three';
import { mulberry32 } from './rng.js';
import { inStorm } from './world.js';

function makePoints(count, color, size, opacity, additive = true) {
  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array(count * 3);
  const alpha = new Float32Array(count);
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('alpha', new THREE.BufferAttribute(alpha, 1));
  // Per-particle alpha needs a small shader: PointsMaterial has no such attribute.
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(color) },
      uSize: { value: size },
      uOpacity: { value: opacity },
    },
    vertexShader: /* glsl */`
      attribute float alpha;
      varying float vA;
      uniform float uSize;
      void main() {
        vA = alpha;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = uSize * (240.0 / max(1.0, -mv.z));
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */`
      varying float vA;
      uniform vec3 uColor;
      uniform float uOpacity;
      void main() {
        vec2 c = gl_PointCoord - 0.5;
        float d = smoothstep(0.5, 0.12, length(c));
        gl_FragColor = vec4(uColor, vA * uOpacity * d);
        if (gl_FragColor.a < 0.01) discard;
      }`,
    transparent: true,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    depthWrite: false,
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  // Park every particle far underground until it is spawned.
  for (let i = 0; i < count; i++) pos[i * 3 + 1] = -9999;
  return { points, pos, alpha, count, mat };
}

export function buildParticles(scene, flight, seed = 7) {
  const rng = mulberry32(seed * 101 + 3);
  const group = new THREE.Group();
  scene.add(group);

  // --- wingtip contrail: a fading ribbon of 240 points ---
  const TRAIL = 240;
  const trail = makePoints(TRAIL, 0xffd9a0, 1.6, 0.4);
  const trailLife = new Float32Array(TRAIL);
  const trailHead = { i: 0 };
  group.add(trail.points);

  // --- celebration bursts: 360 points, spawned on gate/pylon/drop events ---
  const BURST = 360;
  const burst = makePoints(BURST, 0xffc46b, 3.2, 0.95);
  const burstVel = new Float32Array(BURST * 3);
  const burstLife = new Float32Array(BURST);
  group.add(burst.points);

  // --- storm rain: 1400 streaks in a box that follows the aircraft ---
  const RAIN = 1400;
  const rain = makePoints(RAIN, 0x9ab8e8, 1.6, 0.5);
  const rainPos = rain.pos;
  for (let i = 0; i < RAIN; i++) {
    rainPos[i * 3] = (rng() - 0.5) * 240;
    rainPos[i * 3 + 1] = rng() * 120;
    rainPos[i * 3 + 2] = (rng() - 0.5) * 240;
  }
  rain.points.visible = false;
  group.add(rain.points);

  // --- landing dust: 160 soft puffs kicked up on touchdown ---
  const DUST = 160;
  const dust = makePoints(DUST, 0xcbb89a, 4.5, 0.5, false);
  const dustVel = new Float32Array(DUST * 3);
  const dustLife = new Float32Array(DUST);
  group.add(dust.points);

  function spawnBurst(x, y, z, colorHex = 0xffc46b, n = 90, speed = 26) {
    burst.mat.uniforms.uColor.value.setHex(colorHex);
    let placed = 0;
    for (let i = 0; i < BURST && placed < n; i++) {
      if (burstLife[i] > 0) continue;
      burstLife[i] = 1;
      burst.pos[i * 3] = x; burst.pos[i * 3 + 1] = y; burst.pos[i * 3 + 2] = z;
      const a = rng() * Math.PI * 2, b = (rng() - 0.5) * Math.PI;
      const s = speed * (0.4 + rng() * 0.8);
      burstVel[i * 3] = Math.cos(a) * Math.cos(b) * s;
      burstVel[i * 3 + 1] = Math.sin(b) * s;
      burstVel[i * 3 + 2] = Math.sin(a) * Math.cos(b) * s;
      placed += 1;
    }
  }

  function spawnDust(x, y, z, n = 60) {
    let placed = 0;
    for (let i = 0; i < DUST && placed < n; i++) {
      if (dustLife[i] > 0) continue;
      dustLife[i] = 1;
      dust.pos[i * 3] = x + (rng() - 0.5) * 6;
      dust.pos[i * 3 + 1] = y + rng() * 1.5;
      dust.pos[i * 3 + 2] = z + (rng() - 0.5) * 6;
      dustVel[i * 3] = (rng() - 0.5) * 14;
      dustVel[i * 3 + 1] = 2 + rng() * 5;
      dustVel[i * 3 + 2] = (rng() - 0.5) * 14;
      placed += 1;
    }
  }

  let lastTrailEmit = 0;
  return {
    spawnBurst, spawnDust,
    update(simTime, dt) {
      const p = flight.pos;
      // Contrail: emit from both wingtips while fast and airborne.
      if (!flight.onGround && flight.speed > 40 && simTime - lastTrailEmit > 0.03) {
        lastTrailEmit = simTime;
        const fx = Math.sin(flight.heading), fz = -Math.cos(flight.heading);
        const rx = Math.cos(flight.heading), rz = Math.sin(flight.heading);
        for (const side of [-4.2, 4.2]) {
          const i = trailHead.i;
          trailHead.i = (trailHead.i + 1) % TRAIL;
          trail.pos[i * 3] = p.x + rx * side - fx * 0.5;
          trail.pos[i * 3 + 1] = p.y - 0.2;
          trail.pos[i * 3 + 2] = p.z + rz * side - fz * 0.5;
          trailLife[i] = 1;
        }
      }
      for (let i = 0; i < TRAIL; i++) {
        if (trailLife[i] > 0) {
          trailLife[i] -= dt * 0.85;
          trail.pos[i * 3 + 1] += dt * 0.8; // warm air lifts the trail
        }
        trail.alpha[i] = Math.max(0, trailLife[i]) * 0.8;
      }
      trail.points.geometry.attributes.position.needsUpdate = true;
      trail.points.geometry.attributes.alpha.needsUpdate = true;

      // Bursts: fly out, slow, fade.
      for (let i = 0; i < BURST; i++) {
        if (burstLife[i] <= 0) { burst.alpha[i] = 0; continue; }
        burstLife[i] -= dt * 0.9;
        burst.pos[i * 3] += burstVel[i * 3] * dt;
        burst.pos[i * 3 + 1] += burstVel[i * 3 + 1] * dt;
        burst.pos[i * 3 + 2] += burstVel[i * 3 + 2] * dt;
        burstVel[i * 3] *= 0.985; burstVel[i * 3 + 1] *= 0.985; burstVel[i * 3 + 2] *= 0.985;
        burst.alpha[i] = Math.max(0, burstLife[i]);
      }
      burst.points.geometry.attributes.position.needsUpdate = true;
      burst.points.geometry.attributes.alpha.needsUpdate = true;

      // Rain: only inside the storm band; streaks fall and wrap around the plane.
      const stormy = inStorm(p.z) && !flight.onGround;
      rain.points.visible = stormy;
      if (stormy) {
        for (let i = 0; i < RAIN; i++) {
          rainPos[i * 3 + 1] -= 95 * dt;
          rainPos[i * 3] += 12 * dt; // wind slant
          if (rainPos[i * 3 + 1] < 0) {
            rainPos[i * 3 + 1] = 110;
            rainPos[i * 3] = (rng() - 0.5) * 240;
            rainPos[i * 3 + 2] = (rng() - 0.5) * 240;
          }
        }
        rain.points.position.set(p.x, p.y - 40, p.z);
        rain.points.geometry.attributes.position.needsUpdate = true;
      }

      // Dust: rise and spread, then fade.
      for (let i = 0; i < DUST; i++) {
        if (dustLife[i] <= 0) { dust.alpha[i] = 0; continue; }
        dustLife[i] -= dt * 0.7;
        dust.pos[i * 3] += dustVel[i * 3] * dt;
        dust.pos[i * 3 + 1] += dustVel[i * 3 + 1] * dt;
        dust.pos[i * 3 + 2] += dustVel[i * 3 + 2] * dt;
        dustVel[i * 3 + 1] *= 0.98;
        dust.alpha[i] = Math.max(0, dustLife[i]) * 0.6;
      }
      dust.points.geometry.attributes.position.needsUpdate = true;
      dust.points.geometry.attributes.alpha.needsUpdate = true;
    },
  };
}
