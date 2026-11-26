// canyon.js — the canyon world geometry for Senja Express.
// Terrain from world.js heightAt(), a river, a lit cliff town, two bridges,
// two runways with windsocks, and drifting cloud puffs. All placement is
// seeded, so the same seed builds the same world every run.

import * as THREE from 'three';
import { mulberry32, clamp } from './rng.js';
import { WORLD_SEED, heightAt, START_STRIP, END_STRIP, DROP_ZONES } from './world.js';

function terrainColor(x, z, h, slope) {
  // Warm dusk palette: rust rock on the walls, scrub green on the flats,
  // pale sand along the river, pale stone on the mesa.
  const c = new THREE.Color();
  if (h < 6) c.setHex(0xc2a878);            // river sand
  else if (slope > 0.55) c.setHex(0x8a5a44); // steep rust rock
  else if (h > 120) c.setHex(0x9a7a5c);      // high walls
  else if (h > 80) c.setHex(0xb08a5e);       // mesa stone
  else c.setHex(0x5f7a4a);                   // scrub flats
  // Sunset tint varies with height so the walls catch the light.
  const warm = clamp((h - 10) / 140, 0, 1) * 0.25;
  c.r += warm * 0.35; c.g += warm * 0.08;
  return c;
}

export function buildCanyon(scene, seed = WORLD_SEED) {
  const rng = mulberry32(seed * 31 + 5);
  const group = new THREE.Group();
  scene.add(group);

  // --- terrain mesh: 260 x 300 segments over a 2600 x 4600 m slab ---
  const W = 2600, D = 4600, SX = 150, SZ = 170;
  const geo = new THREE.PlaneGeometry(W, D, SX, SZ);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const tmp = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i) - 150; // shift slab so it covers z +2150 .. -2450
    const h = heightAt(x, z, seed);
    pos.setY(i, h);
    pos.setZ(i, z);
    const slope = Math.abs(heightAt(x + 8, z, seed) - h) / 8
      + Math.abs(heightAt(x, z + 8, seed) - h) / 8;
    tmp.copy(terrainColor(x, z, h, slope));
    // Slight per-vertex jitter so the flats are not dead flat.
    const j = (rng() - 0.5) * 0.06;
    colors[i * 3] = tmp.r + j; colors[i * 3 + 1] = tmp.g + j; colors[i * 3 + 2] = tmp.b + j;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  const terrain = new THREE.Mesh(
    geo,
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0 }),
  );
  terrain.position.set(0, 0, 0);
  group.add(terrain);

  // --- river: a dark reflective ribbon down the canyon floor ---
  const riverGeo = new THREE.PlaneGeometry(86, 4400, 1, 1);
  riverGeo.rotateX(-Math.PI / 2);
  const river = new THREE.Mesh(
    riverGeo,
    new THREE.MeshStandardMaterial({
      color: 0x2e4a6e, roughness: 0.15, metalness: 0.55,
    }),
  );
  river.material.emissive = new THREE.Color(0x1a2c4a);
  river.position.set(0, 3.2, -150);
  group.add(river);

  // --- cliff town: instanced boxes with warm lit windows on the east shelf ---
  const townCount = 46;
  const boxGeo = new THREE.BoxGeometry(1, 1, 1);
  const boxMat = new THREE.MeshStandardMaterial({ roughness: 0.9, metalness: 0 });
  const town = new THREE.InstancedMesh(boxGeo, boxMat, townCount);
  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const sc = new THREE.Vector3();
  const col = new THREE.Color();
  for (let i = 0; i < townCount; i++) {
    const x = 92 + rng() * 88;
    const z = -780 + rng() * 260;
    const w = 10 + rng() * 14, d = 10 + rng() * 14, hgt = 8 + rng() * 22;
    const y = heightAt(x, z, seed) + hgt / 2 - 1;
    m4.compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(w, hgt, d));
    town.setMatrixAt(i, m4);
    // Warm dusk walls; a few windows glow via emissive-leaning colours.
    col.setHSL(0.07 + rng() * 0.05, 0.35 + rng() * 0.2, 0.32 + rng() * 0.18);
    town.setColorAt(i, col);
  }
  town.instanceMatrix.needsUpdate = true;
  if (town.instanceColor) town.instanceColor.needsUpdate = true;
  group.add(town);

  // Glowing window dots on the town: cheap Points, warm gold.
  const winCount = 320;
  const winPos = new Float32Array(winCount * 3);
  for (let i = 0; i < winCount; i++) {
    const x = 92 + rng() * 88;
    const z = -780 + rng() * 260;
    winPos[i * 3] = x;
    winPos[i * 3 + 1] = heightAt(x, z, seed) + 3 + rng() * 20;
    winPos[i * 3 + 2] = z;
  }
  const winGeo = new THREE.BufferGeometry();
  winGeo.setAttribute('position', new THREE.BufferAttribute(winPos, 3));
  const windows = new THREE.Points(winGeo, new THREE.PointsMaterial({
    color: 0xffc46b, size: 2.2, sizeAttenuation: true,
    transparent: true, opacity: 0.95, depthWrite: false,
  }));
  group.add(windows);

  // --- two arch bridges across the canyon ---
  for (const bz of [850, -300]) {
    const bridge = new THREE.Group();
    const deck = new THREE.Mesh(
      new THREE.BoxGeometry(340, 3, 14),
      new THREE.MeshStandardMaterial({ color: 0x5a4a3a, roughness: 0.85 }),
    );
    deck.position.y = 62;
    bridge.add(deck);
    const arch = new THREE.Mesh(
      new THREE.TorusGeometry(150, 4, 8, 24, Math.PI),
      new THREE.MeshStandardMaterial({ color: 0x8a6a4a, roughness: 0.8 }),
    );
    arch.rotation.z = 0;
    arch.rotation.y = Math.PI / 2;
    arch.position.y = 62;
    arch.scale.set(1, 0.55, 1);
    bridge.add(arch);
    for (const px of [-80, 80]) {
      const pier = new THREE.Mesh(
        new THREE.BoxGeometry(8, 60, 10),
        new THREE.MeshStandardMaterial({ color: 0x6a5244, roughness: 0.9 }),
      );
      pier.position.set(px, 32, 0);
      bridge.add(pier);
    }
    bridge.position.z = bz;
    group.add(bridge);
  }

  // --- runways: dark strips, white centreline dashes, threshold bars ---
  function buildStrip(strip, isEnd) {
    const g = new THREE.Group();
    const len = strip.zMax - strip.zMin;
    const pad = new THREE.Mesh(
      new THREE.BoxGeometry(strip.halfWidth * 2 + 8, 1, len + 20),
      new THREE.MeshStandardMaterial({ color: 0x3a3a40, roughness: 0.95 }),
    );
    pad.position.set(strip.x, strip.y + 0.4, (strip.zMin + strip.zMax) / 2);
    g.add(pad);
    const dashMat = new THREE.MeshBasicMaterial({ color: 0xf5f0e0 });
    for (let z = strip.zMin + 15; z < strip.zMax - 10; z += 30) {
      const dash = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.3, 14), dashMat);
      dash.position.set(strip.x, strip.y + 1.0, z);
      g.add(dash);
    }
    // Threshold bars at both ends.
    for (const tz of [strip.zMin + 6, strip.zMax - 6]) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(strip.halfWidth * 2 - 2, 0.3, 3), dashMat);
      bar.position.set(strip.x, strip.y + 1.0, tz);
      g.add(bar);
    }
    // Edge lights: small amber dots along both sides.
    const edgePos = [];
    for (let z = strip.zMin + 5; z <= strip.zMax - 5; z += 25) {
      edgePos.push(strip.x - strip.halfWidth - 2, strip.y + 1.5, z);
      edgePos.push(strip.x + strip.halfWidth + 2, strip.y + 1.5, z);
    }
    const eg = new THREE.BufferGeometry();
    eg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(edgePos), 3));
    g.add(new THREE.Points(eg, new THREE.PointsMaterial({
      color: 0xffb347, size: 2.6, sizeAttenuation: true, transparent: true, opacity: 0.95,
    })));
    // Hangar + windsock near the start strip only.
    if (!isEnd) {
      const hangar = new THREE.Mesh(
        new THREE.BoxGeometry(34, 14, 26),
        new THREE.MeshStandardMaterial({ color: 0x7a6a58, roughness: 0.85 }),
      );
      hangar.position.set(42, strip.y + 7, strip.zMin + 30);
      g.add(hangar);
      const roof = new THREE.Mesh(
        new THREE.CylinderGeometry(13, 13, 34, 12, 1, false, 0, Math.PI),
        new THREE.MeshStandardMaterial({ color: 0x9a7a5a, roughness: 0.8 }),
      );
      roof.rotation.z = Math.PI / 2;
      roof.rotation.y = Math.PI / 2;
      roof.position.set(42, strip.y + 14, strip.zMin + 30);
      g.add(roof);
    }
    // Windsock: pole + orange cone that swings with the wind.
    const pole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.35, 0.35, 12, 6),
      new THREE.MeshStandardMaterial({ color: 0xd8d8d8, roughness: 0.6 }),
    );
    pole.position.set(strip.halfWidth + 10, strip.y + 6, strip.zMin + 12);
    g.add(pole);
    const sock = new THREE.Mesh(
      new THREE.ConeGeometry(2.2, 9, 8),
      new THREE.MeshStandardMaterial({ color: 0xea580c, roughness: 0.7, emissive: 0x431505, emissiveIntensity: 0.4 }),
    );
    sock.rotation.z = Math.PI / 2;
    sock.position.set(strip.halfWidth + 10, strip.y + 12.5, strip.zMin + 12);
    g.add(sock);
    group.add(g);
    return { sock };
  }
  const startParts = buildStrip(START_STRIP, false);
  buildStrip(END_STRIP, true);

  // --- drifting cloud puffs: flattened icospheres, warm-lit ---
  const cloudCount = 56;
  const cloudGeo = new THREE.IcosahedronGeometry(1, 1);
  const cloudMat = new THREE.MeshStandardMaterial({
    color: 0xf2c9a0, roughness: 1, metalness: 0,
    transparent: true, opacity: 0.7, emissive: 0x8a4a2a, emissiveIntensity: 0.25,
  });
  const clouds = new THREE.InstancedMesh(cloudGeo, cloudMat, cloudCount);
  const cloudData = [];
  for (let i = 0; i < cloudCount; i++) {
    const x = (rng() - 0.5) * 2400;
    const z = 1900 - rng() * 4200;
    const y = 210 + rng() * 140;
    const s = 22 + rng() * 34;
    cloudData.push({ x, y, z, s, drift: 1.5 + rng() * 2.5 });
    m4.compose(
      new THREE.Vector3(x, y, z), q,
      new THREE.Vector3(s, s * 0.32, s * 0.7),
    );
    clouds.setMatrixAt(i, m4);
  }
  clouds.instanceMatrix.needsUpdate = true;
  group.add(clouds);

  return {
    update(simTime) {
      // Clouds drift slowly east; the sock swings gently.
      for (let i = 0; i < cloudCount; i++) {
        const c = cloudData[i];
        const x = c.x + simTime * c.drift;
        const wrapped = ((x + 1300) % 2600) - 1300;
        m4.compose(
          new THREE.Vector3(wrapped, c.y + Math.sin(simTime * 0.05 + i) * 2, c.z), q,
          new THREE.Vector3(c.s, c.s * 0.32, c.s * 0.7),
        );
        clouds.setMatrixAt(i, m4);
      }
      clouds.instanceMatrix.needsUpdate = true;
      startParts.sock.rotation.y = Math.sin(simTime * 0.4) * 0.35;
    },
  };
}
