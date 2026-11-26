// sky.js — the sunset sky dome for Senja Express.
// A big inverted sphere with a custom GLSL gradient: deep indigo zenith,
// orange band at the horizon, a glowing sun disc, fbm cloud wisps and early
// stars. Time comes from the simulation clock so ?shot= poses are stable.

import * as THREE from 'three';

const VERT = /* glsl */`
varying vec3 vDir;
void main() {
  vDir = normalize(position);
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_Position.z = gl_Position.w; // pin to the far plane
}
`;

const FRAG = /* glsl */`
precision highp float;
varying vec3 vDir;
uniform float uTime;
uniform vec3 uSunDir;

float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p){
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
             mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}
float fbm(vec2 p){
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 4; i++){ v += a * noise(p); p *= 2.03; a *= 0.5; }
  return v;
}

void main() {
  vec3 d = normalize(vDir);
  float h = clamp(d.y, -0.08, 1.0);
  // Sunset palette: indigo zenith -> violet -> burning orange horizon.
  vec3 zenith = vec3(0.09, 0.16, 0.42);
  vec3 mid    = vec3(0.45, 0.24, 0.42);
  vec3 horizon= vec3(0.98, 0.48, 0.16);
  vec3 col = mix(horizon, mid, smoothstep(0.0, 0.22, h));
  col = mix(col, zenith, smoothstep(0.18, 0.65, h));
  // Sun disc + halo, low over the northern horizon.
  float sunAmt = max(dot(d, normalize(uSunDir)), 0.0);
  col += vec3(1.0, 0.75, 0.42) * pow(sunAmt, 220.0) * 2.2;   // disc
  col += vec3(1.0, 0.45, 0.15) * pow(sunAmt, 7.0) * 0.55;    // halo
  // Slow cloud wisps, denser near the horizon.
  vec2 cuv = d.xz / max(d.y + 0.18, 0.12);
  float cl = fbm(cuv * 1.6 + vec2(uTime * 0.008, uTime * 0.003));
  float band = smoothstep(0.55, 0.15, abs(d.y - 0.16));
  float cloud = smoothstep(0.52, 0.78, cl) * band;
  vec3 cloudCol = mix(vec3(0.98, 0.55, 0.28), vec3(0.62, 0.36, 0.55), clamp(d.y * 2.0, 0.0, 1.0));
  col = mix(col, cloudCol, cloud * 0.75);
  // Early stars fading in near the zenith.
  float star = step(0.9985, hash(floor(d.xz / max(d.y, 0.05) * 220.0)));
  col += vec3(0.9) * star * smoothstep(0.35, 0.8, d.y) * 0.8;
  gl_FragColor = vec4(col, 1.0);
}
`;

export function createSky(scene) {
  const uniforms = {
    uTime: { value: 0 },
    uSunDir: { value: new THREE.Vector3(-0.25, 0.16, -1).normalize() },
  };
  const geo = new THREE.SphereGeometry(4200, 32, 20);
  const mat = new THREE.ShaderMaterial({
    uniforms, vertexShader: VERT, fragmentShader: FRAG,
    side: THREE.BackSide, depthWrite: false, fog: false,
  });
  const dome = new THREE.Mesh(geo, mat);
  dome.frustumCulled = false;
  dome.renderOrder = -10;
  scene.add(dome);

  // Warm low sun + cool ambient so the canyon reads at dusk.
  const sun = new THREE.DirectionalLight(0xffb36b, 2.4);
  sun.position.set(-600, 380, -2400);
  scene.add(sun);
  const hemi = new THREE.HemisphereLight(0x4a5fa8, 0x3a2418, 0.85);
  scene.add(hemi);
  const bounce = new THREE.AmbientLight(0x604060, 0.35);
  scene.add(bounce);

  return {
    update(simTime, planePos) {
      uniforms.uTime.value = simTime;
      dome.position.set(planePos.x, 0, planePos.z);
    },
  };
}
