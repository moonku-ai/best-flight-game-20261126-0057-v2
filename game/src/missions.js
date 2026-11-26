// missions.js — the visible mission hardware for Senja Express.
// Glowing gates, striped slalom pylons, drop-zone beacons, the storm wall and
// falling cargo crates. Meshes read the pure flight state; nothing here owns
// game logic — flight.js decides passes, misses and scores.

import * as THREE from 'three';
import { GATES, DROP_ZONES, PYLONS, STORM, heightAt } from './world.js';

export function buildMissions(scene, flight) {
  const group = new THREE.Group();
  scene.add(group);

  // --- gates: orange torus + translucent disc, pulsing when active ---
  const gateMeshes = GATES.map((g, i) => {
    const m = new THREE.Group();
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(10, 0.9, 10, 40),
      new THREE.MeshStandardMaterial({
        color: 0xea580c, emissive: 0xea580c, emissiveIntensity: 1.6, roughness: 0.4,
      }),
    );
    m.add(ring);
    const disc = new THREE.Mesh(
      new THREE.CircleGeometry(9.4, 32),
      new THREE.MeshBasicMaterial({
        color: 0xff9a3d, transparent: true, opacity: 0.10,
        side: THREE.DoubleSide, depthWrite: false,
      }),
    );
    m.add(disc);
    // Number plate above the gate so the run order reads at a glance.
    const plate = new THREE.Mesh(
      new THREE.BoxGeometry(7, 2.4, 0.4),
      new THREE.MeshStandardMaterial({ color: 0x1e3a8a, emissive: 0x1e3a8a, emissiveIntensity: 0.5 }),
    );
    plate.position.y = 12.5;
    m.add(plate);
    m.position.set(g.x, g.y, g.z);
    group.add(m);
    return { mesh: m, ring, disc, index: i };
  });

  // --- pylons: tall striped cones with a glowing tip light ---
  const pylonMeshes = PYLONS.map((p, i) => {
    const m = new THREE.Group();
    const cone = new THREE.Mesh(
      new THREE.ConeGeometry(3.2, 26, 10),
      new THREE.MeshStandardMaterial({ color: i % 2 === 0 ? 0xea580c : 0x3b82f6, roughness: 0.6, emissive: 0x222222, emissiveIntensity: 0.3 }),
    );
    cone.position.y = 13;
    m.add(cone);
    const tip = new THREE.Mesh(
      new THREE.SphereGeometry(0.9, 10, 10),
      new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffd27a, emissiveIntensity: 2.2 }),
    );
    tip.position.y = 27;
    m.add(tip);
    // Ground ring so the pass line reads from the air.
    const base = new THREE.Mesh(
      new THREE.RingGeometry(11, 13, 32),
      new THREE.MeshBasicMaterial({ color: 0xffc46b, transparent: true, opacity: 0.55, side: THREE.DoubleSide }),
    );
    base.rotation.x = -Math.PI / 2;
    base.position.y = 0.6;
    m.add(base);
    m.position.set(p.x, heightAt(p.x, p.z), p.z);
    group.add(m);
    return { mesh: m, cone, tip, index: i };
  });

  // --- drop zones: ground ring + vertical beacon column + a barge/plaza marker ---
  const zoneMeshes = DROP_ZONES.map((zone, i) => {
    const m = new THREE.Group();
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(zone.radius - 1.5, zone.radius, 40),
      new THREE.MeshBasicMaterial({ color: 0x22ff88, transparent: true, opacity: 0.8, side: THREE.DoubleSide }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = zone.y + 1;
    m.add(ring);
    const beam = new THREE.Mesh(
      new THREE.CylinderGeometry(2.2, 2.2, 120, 12, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0x22ff88, transparent: true, opacity: 0.10,
        side: THREE.DoubleSide, depthWrite: false,
      }),
    );
    beam.position.y = zone.y + 60;
    m.add(beam);
    // The barge itself (zone 0) or a plaza pad (zone 1).
    const pad = new THREE.Mesh(
      new THREE.BoxGeometry(zone.radius * 1.6, 2, zone.radius * 1.6),
      new THREE.MeshStandardMaterial({ color: 0x4a3a28, roughness: 0.9 }),
    );
    pad.position.y = zone.y;
    m.add(pad);
    m.position.set(zone.x, 0, zone.z);
    group.add(m);
    return { mesh: m, ring, beam, index: i };
  });

  // --- storm wall: a band of dark cloud billboards across the canyon ---
  const stormGroup = new THREE.Group();
  const stormMat = new THREE.MeshStandardMaterial({
    color: 0x2c2c3e, roughness: 1, transparent: true, opacity: 0.6,
    emissive: 0x1a1a2e, emissiveIntensity: 0.5,
  });
  const stormClouds = [];
  for (let i = 0; i < 30; i++) {
    const s = new THREE.Mesh(new THREE.IcosahedronGeometry(9 + (i % 5) * 3.5, 1), stormMat);
    let x = -260 + ((i * 137) % 520);
    if (Math.abs(x) < 70) x += x >= 0 ? 70 : -70; // keep the flight corridor clear
    const z = STORM.zFar + ((i * 89) % 140);
    const y = 60 + ((i * 53) % 90);
    s.position.set(x, y, z);
    s.scale.y = 0.32;
    stormGroup.add(s);
    stormClouds.push(s);
  }
  // Lightning flash light inside the storm.
  const lightning = new THREE.PointLight(0xbfd4ff, 0, 500);
  lightning.position.set(0, 120, (STORM.zNear + STORM.zFar) / 2);
  stormGroup.add(lightning);
  group.add(stormGroup);

  // --- falling crates (rendered from flight.crates) ---
  const crateGeo = new THREE.BoxGeometry(2.2, 2.2, 2.2);
  const crateMat = new THREE.MeshStandardMaterial({ color: 0xc2702a, roughness: 0.85 });
  const chuteMat = new THREE.MeshBasicMaterial({ color: 0xff5533, transparent: true, opacity: 0.85, side: THREE.DoubleSide });
  const crateMeshes = [];
  for (let i = 0; i < 2; i++) {
    const c = new THREE.Group();
    const box = new THREE.Mesh(crateGeo, crateMat);
    c.add(box);
    const chute = new THREE.Mesh(new THREE.CircleGeometry(3.4, 12), chuteMat);
    chute.rotation.x = -Math.PI / 2;
    chute.position.y = 4.2;
    chute.visible = false;
    c.add(chute);
    c.visible = false;
    group.add(c);
    crateMeshes.push({ group: c, chute });
  }

  function nextGateIndex() {
    for (let i = 0; i < flight.gates.length; i++) if (flight.gates[i] === 'pending') return i;
    return -1;
  }

  return {
    update(simTime, dt) {
      const activeGate = nextGateIndex();
      gateMeshes.forEach((g) => {
        const state = flight.gates[g.index];
        const active = g.index === activeGate;
        const pulse = 1 + (active ? Math.sin(simTime * 5) * 0.12 : 0);
        g.mesh.scale.setScalar(pulse);
        if (state === 'passed') {
          g.ring.material.emissive.setHex(0x22cc66);
          g.ring.material.color.setHex(0x22cc66);
          g.disc.material.color.setHex(0x22cc66);
          g.disc.material.opacity = 0.05;
        } else if (state === 'missed') {
          g.ring.material.emissive.setHex(0x888888);
          g.ring.material.color.setHex(0x888888);
          g.ring.material.emissiveIntensity = 0.25;
          g.disc.material.opacity = 0.02;
        } else {
          g.ring.material.emissiveIntensity = active ? 2.4 : 0.9;
          g.ring.material.color.setHex(active ? 0xffb347 : 0xea580c);
        }
      });
      pylonMeshes.forEach((p) => {
        const state = flight.pylons[p.index];
        if (state === 'passed') {
          p.tip.material.emissive.setHex(0x22cc66);
          p.cone.material.emissive.setHex(0x0a4422);
        } else if (state === 'missed') {
          p.tip.material.emissive.setHex(0x666666);
          p.tip.material.emissiveIntensity = 0.4;
        }
      });
      zoneMeshes.forEach((z) => {
        const done = flight.drops[z.index] === 'scored';
        z.ring.material.color.setHex(done ? 0x22cc66 : 0x22ff88);
        z.beam.material.opacity = done ? 0.03 : 0.08 + Math.sin(simTime * 3 + z.index * 2) * 0.04;
      });
      // Lightning: rare deterministic flashes while the player is near the storm.
      const nearStorm = Math.abs(flight.pos.z - (STORM.zNear + STORM.zFar) / 2) < 420;
      const flash = nearStorm && (Math.sin(simTime * 0.7) * Math.sin(simTime * 1.9) > 0.86);
      lightning.intensity = flash ? 900 : 0;
      lightning.position.x = Math.sin(simTime * 0.3) * 160;
      // Crates follow the flight model.
      crateMeshes.forEach((cm, i) => {
        const c = flight.crates[i];
        if (!c || c.landed) { cm.group.visible = false; return; }
        cm.group.visible = true;
        cm.group.position.set(c.x, c.y, c.z);
        cm.group.rotation.y += dt * 1.5;
        cm.chute.visible = c.vy < -3;
      });
    },
  };
}
