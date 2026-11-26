// plane.js — the courier aircraft for Senja Express.
// A low-wing monoplane built from primitives: cream fuselage, sunset-orange
// stripe, deep-blue tail, spinning prop, nav lights. The mesh follows the
// pure flight model every frame; the prop and control surfaces animate.

import * as THREE from 'three';

export function buildPlane(scene) {
  const group = new THREE.Group();
  scene.add(group);

  const cream = new THREE.MeshStandardMaterial({ color: 0xf3e9d2, roughness: 0.55, metalness: 0.15 });
  const orange = new THREE.MeshStandardMaterial({ color: 0xea580c, roughness: 0.5, metalness: 0.2 });
  const navy = new THREE.MeshStandardMaterial({ color: 0x1e3a8a, roughness: 0.5, metalness: 0.25 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x2a2a30, roughness: 0.7, metalness: 0.3 });
  const glass = new THREE.MeshStandardMaterial({ color: 0x1a2c4a, roughness: 0.1, metalness: 0.8 });

  // Fuselage: a tapered cylinder pointing -Z (nose forward).
  const fus = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.9, 5.4, 12), cream);
  fus.rotation.x = Math.PI / 2;
  fus.position.z = 0.2;
  group.add(fus);
  // Nose cone.
  const nose = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.28, 1.1, 12), orange);
  nose.rotation.x = Math.PI / 2;
  nose.position.z = -2.9;
  group.add(nose);
  // Orange cheatline stripe along the fuselage.
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.22, 4.6), orange);
  stripe.position.set(0, 0.12, 0.2);
  group.add(stripe);
  // Canopy: dark glass bubble.
  const canopy = new THREE.Mesh(new THREE.SphereGeometry(0.72, 16, 12), glass);
  canopy.scale.set(0.85, 0.62, 1.5);
  canopy.position.set(0, 0.62, -0.7);
  group.add(canopy);

  // Main wing: low, slightly tapered, with orange tips.
  function wingPanel(side) {
    const g = new THREE.Group();
    const panel = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.14, 1.5), cream);
    panel.position.set(side * 2.1, -0.25, -0.2);
    g.add(panel);
    const tip = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.16, 1.5), orange);
    tip.position.set(side * 3.95, -0.25, -0.2);
    g.add(tip);
    // Aileron (animates with roll input).
    const ail = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.08, 0.5), navy);
    ail.position.set(side * 2.6, -0.25, 0.62);
    ail.userData.isAileron = true;
    ail.userData.side = side;
    g.add(ail);
    return g;
  }
  const wingL = wingPanel(-1);
  const wingR = wingPanel(1);
  group.add(wingL, wingR);

  // Tail: horizontal stabiliser + vertical fin, deep blue.
  const stab = new THREE.Mesh(new THREE.BoxGeometry(3.0, 0.12, 1.0), navy);
  stab.position.set(0, 0.25, 2.7);
  group.add(stab);
  const fin = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.5, 1.2), navy);
  fin.position.set(0, 0.85, 2.7);
  group.add(fin);
  // Elevator (animates with pitch input).
  const elev = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.08, 0.45), orange);
  elev.position.set(0, 0.25, 3.25);
  group.add(elev);

  // Propeller: hub + two blades, spins with throttle.
  const prop = new THREE.Group();
  prop.position.set(0, 0, -3.55);
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.3, 10), dark);
  hub.rotation.x = Math.PI / 2;
  prop.add(hub);
  const bladeGeo = new THREE.BoxGeometry(0.28, 2.6, 0.08);
  const blade1 = new THREE.Mesh(bladeGeo, dark);
  const blade2 = new THREE.Mesh(bladeGeo, dark);
  blade2.rotation.z = Math.PI / 2;
  prop.add(blade1, blade2);
  // Translucent prop disc so the spin reads at speed.
  const disc = new THREE.Mesh(
    new THREE.CircleGeometry(1.35, 24),
    new THREE.MeshBasicMaterial({ color: 0x888888, transparent: true, opacity: 0.12, side: THREE.DoubleSide }),
  );
  prop.add(disc);
  group.add(prop);

  // Landing gear: two wheels + struts.
  const gearParts = [];
  for (const side of [-1, 1]) {
    const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.9, 6), dark);
    strut.position.set(side * 0.9, -0.9, -0.6);
    group.add(strut);
    gearParts.push(strut);
    const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.22, 12), dark);
    wheel.rotation.z = Math.PI / 2;
    wheel.position.set(side * 0.9, -1.35, -0.6);
    group.add(wheel);
    gearParts.push(wheel);
  }

  // Nav lights: red port, green starboard, white tail (emissive, always on).
  function navLight(color, x, y, z) {
    const m = new THREE.Mesh(
      new THREE.SphereGeometry(0.12, 8, 8),
      new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 2.5 }),
    );
    m.position.set(x, y, z);
    group.add(m);
    return m;
  }
  navLight(0xff2222, -4.3, -0.25, -0.2);
  navLight(0x22ff66, 4.3, -0.25, -0.2);
  navLight(0xffffff, 0, 0.3, 3.3);

  // Cargo bay door under the fuselage (opens visually when a crate drops).
  const bayDoor = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.06, 1.2), navy);
  bayDoor.position.set(0, -0.62, 0.9);
  group.add(bayDoor);

  const ailerons = [];
  group.traverse((o) => { if (o.userData.isAileron) ailerons.push(o); });

  return {
    group,
    sync(flight, dt, simTime) {
      const p = flight.pos;
      group.position.set(p.x, p.y, p.z);
      // Heading 0 faces -Z; bank rolls around the forward axis.
      group.rotation.order = 'YXZ';
      group.rotation.y = flight.heading;
      group.rotation.x = -flight.pitch;
      group.rotation.z = -flight.bank;
      // Prop spins faster with throttle; disc fades in with speed.
      prop.rotation.z += dt * (4 + flight.throttle * 90);
      disc.material.opacity = 0.05 + Math.min(0.16, flight.speed * 0.002);
      // Control surfaces follow the last inputs (stored on the flight object).
      const rollIn = flight._rollIn || 0;
      const pitchIn = flight._pitchIn || 0;
      for (const a of ailerons) a.rotation.x = rollIn * 0.5 * a.userData.side;
      elev.rotation.x = -pitchIn * 0.4;
      // Cargo door swings open briefly after a drop.
      const sinceDrop = simTime - (flight._lastDropAt || -99);
      bayDoor.rotation.x = sinceDrop < 1.2 ? -1.1 * (1 - sinceDrop / 1.2) : 0;
      // Gear hides once airborne and fast (retractable look).
      const gearUp = !flight.onGround && flight.speed > 45;
      for (const g of gearParts) g.visible = !gearUp;
    },
  };
}
