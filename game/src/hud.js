// hud.js — the cockpit HUD for Senja Express.
// Plain DOM + 2D canvas: score/combo, stage checklist, instruments, a live
// top-down minimap of the canyon, an attitude indicator, a drop-release cue
// computed from the crate ballistics, and an event feed. No three.js here.

import { GATES, DROP_ZONES, PYLONS, STORM, START_STRIP, END_STRIP, groundAt } from './world.js';

const $ = (id) => document.getElementById(id);

function fmtTime(t) {
  const m = Math.floor(t / 60), s = Math.floor(t % 60);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function buildHud(flight) {
  const els = {
    score: $('hud-score'), combo: $('hud-combo'), timer: $('hud-timer'),
    speed: $('hud-speed'), alt: $('hud-alt'), vsi: $('hud-vsi'),
    hdg: $('hud-hdg'), thr: $('hud-thr'), fuel: $('hud-fuel'),
    dmg: $('hud-dmg'), stage: $('hud-stage'), hint: $('hud-hint'),
    feed: $('hud-feed'), banner: $('hud-banner'), dropCue: $('hud-drop'),
    checklist: $('hud-checklist'), compass: $('hud-compass'),
    minimap: $('hud-minimap'), attitude: $('hud-attitude'),
    flash: $('hud-flash'), phase: $('hud-phase'),
  };
  const mapCtx = els.minimap.getContext('2d');
  const attCtx = els.attitude.getContext('2d');
  let lastBannerAt = -99;
  let feedItems = [];

  function pushFeed(text, kind = '') {
    feedItems.unshift({ text, kind, at: flight.time });
    feedItems = feedItems.slice(0, 5);
    els.feed.innerHTML = feedItems
      .map((f) => `<div class="feed-item ${f.kind}">${f.text}</div>`).join('');
  }

  function showBanner(text) {
    els.banner.textContent = text;
    els.banner.classList.add('show');
    lastBannerAt = flight.time;
  }

  // Predict where a crate released right now would land (crate keeps 55% of
  // forward speed, falls under gravity). Used for the DROP NOW cue.
  function predictDropImpact() {
    const p = flight.pos;
    const fx = Math.sin(flight.heading), fz = -Math.cos(flight.heading);
    const vx = fx * flight.speed * 0.55, vz = fz * flight.speed * 0.55;
    const g = groundAt(p.x, p.z);
    const fall = Math.max(0, p.y - g - 1);
    const t = Math.sqrt((2 * fall) / 9.8);
    return { x: p.x + vx * t, z: p.z + vz * t, t };
  }

  function drawMinimap() {
    const W = 190, H = 190;
    const ctx = mapCtx;
    ctx.clearRect(0, 0, W, H);
    // Canyon frame: x -700..700 maps to 0..W, z +1900..-2100 maps to H..0.
    const mx = (x) => ((x + 700) / 1400) * W;
    const mz = (z) => ((1900 - z) / 4000) * H;
    ctx.fillStyle = 'rgba(10,16,38,0.72)';
    ctx.fillRect(0, 0, W, H);
    // River.
    ctx.strokeStyle = '#3b82f6';
    ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(mx(0), 0); ctx.lineTo(mx(0), H); ctx.stroke();
    // Storm band.
    ctx.fillStyle = 'rgba(148,163,184,0.25)';
    ctx.fillRect(0, mz(STORM.zNear), W, mz(STORM.zFar) - mz(STORM.zNear));
    // Runways.
    for (const s of [START_STRIP, END_STRIP]) {
      ctx.fillStyle = '#e8e4d8';
      ctx.fillRect(mx(s.x - 14), mz(s.zMax), 6, mz(s.zMin) - mz(s.zMax));
    }
    // Drop zones.
    for (const z of DROP_ZONES) {
      ctx.strokeStyle = flight.drops[DROP_ZONES.indexOf(z)] === 'scored' ? '#22cc66' : '#22ff88';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(mx(z.x), mz(z.z), 6, 0, Math.PI * 2); ctx.stroke();
    }
    // Gates.
    GATES.forEach((g, i) => {
      ctx.fillStyle = flight.gates[i] === 'passed' ? '#22cc66'
        : flight.gates[i] === 'missed' ? '#666' : '#ff9a3d';
      ctx.beginPath(); ctx.arc(mx(g.x), mz(g.z), 4, 0, Math.PI * 2); ctx.fill();
    });
    // Pylons.
    PYLONS.forEach((p, i) => {
      ctx.fillStyle = flight.pylons[i] === 'passed' ? '#22cc66' : '#7db4ff';
      ctx.fillRect(mx(p.x) - 2, mz(p.z) - 2, 4, 4);
    });
    // Aircraft arrow.
    const px = mx(flight.pos.x), py = mz(flight.pos.z);
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(flight.heading); // map north is up; heading 0 = north
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.moveTo(0, -7); ctx.lineTo(5, 6); ctx.lineTo(-5, 6); ctx.closePath(); ctx.fill();
    ctx.restore();
    // Next objective ring.
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(px, py, 11, 0, Math.PI * 2); ctx.stroke();
  }

  function drawAttitude() {
    const ctx = attCtx;
    const W = 110, H = 110, cx = W / 2, cy = H / 2;
    ctx.clearRect(0, 0, W, H);
    ctx.save();
    ctx.beginPath(); ctx.arc(cx, cy, 52, 0, Math.PI * 2); ctx.clip();
    ctx.translate(cx, cy);
    ctx.rotate(-flight.bank);
    const pitchPx = flight.pitch * 90;
    // Sky / ground split.
    ctx.fillStyle = '#e07b2e';
    ctx.fillRect(-60, -60 + pitchPx, 120, 120);
    ctx.fillStyle = '#1e3a8a';
    ctx.fillRect(-60, -60 + pitchPx - 120, 120, 120);
    // Horizon line + pitch ladder.
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(-52, pitchPx); ctx.lineTo(52, pitchPx); ctx.stroke();
    ctx.lineWidth = 1;
    for (const d of [-20, -10, 10, 20]) {
      const y = pitchPx + d * 1.5;
      ctx.beginPath(); ctx.moveTo(-18, y); ctx.lineTo(18, y); ctx.stroke();
    }
    ctx.restore();
    // Fixed wings marker.
    ctx.strokeStyle = '#ffd27a'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(cx - 34, cy); ctx.lineTo(cx - 12, cy); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(cx + 12, cy); ctx.lineTo(cx + 34, cy); ctx.stroke();
    ctx.fillStyle = '#ffd27a';
    ctx.beginPath(); ctx.arc(cx, cy, 3, 0, Math.PI * 2); ctx.fill();
    // Ring.
    ctx.strokeStyle = 'rgba(255,255,255,0.5)'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(cx, cy, 52, 0, Math.PI * 2); ctx.stroke();
  }

  function drawCompass() {
    const strip = els.compass;
    const hdg = ((flight.heading * 180 / Math.PI) % 360 + 360) % 360;
    const pts = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
    let html = '';
    for (let d = -60; d <= 60; d += 15) {
      const a = (Math.round(hdg) + d + 360) % 360;
      const label = a % 45 === 0 ? pts[Math.round(a / 45) % 8] : String(a).padStart(3, '0');
      const off = (d / 60) * 50;
      html += `<span style="left:${50 + off}%">${label}</span>`;
    }
    strip.innerHTML = html;
  }

  let lastDamage = 0;
  return {
    pushFeed, showBanner,
    update() {
      const f = flight;
      els.score.textContent = String(f.score).padStart(5, '0');
      els.combo.textContent = f.combo > 1 ? `COMBO x${(1 + Math.min(f.combo, 6) * 0.25).toFixed(2)}` : '';
      els.timer.textContent = fmtTime(f.time);
      els.speed.textContent = `${Math.round(f.speed * 1.944)} kt`;
      els.alt.textContent = `${Math.round(f.pos.y * 3.281)} ft`;
      const vsi = Math.round(f.vy * 196.9);
      els.vsi.textContent = `${vsi >= 0 ? '+' : ''}${vsi} fpm`;
      const hdg = ((f.heading * 180 / Math.PI) % 360 + 360) % 360;
      els.hdg.textContent = `${String(Math.round(hdg)).padStart(3, '0')}°`;
      els.thr.style.width = `${Math.round(f.throttle * 100)}%`;
      els.fuel.style.width = `${Math.round(f.fuel)}%`;
      els.fuel.classList.toggle('low', f.fuel < 25);
      els.dmg.style.width = `${f.damage}%`;
      els.stage.textContent = `STAGE ${f.stage + 1}/5: ${f.stageInfo.label}`;
      els.hint.textContent = f.stageInfo.hint;
      els.phase.textContent = f.phase.toUpperCase();
      if (f.damage > lastDamage) {
        els.flash.classList.add('hit');
        setTimeout(() => els.flash.classList.remove('hit'), 350);
      }
      lastDamage = f.damage;

      // Stage checklist with live counts.
      const items = [
        ['1', 'Takeoff', f.stage > 0 || f.phase === 'fly' ? 'done' : ''],
        ['2', `Gate run ${f.gatesDone}/6`, f.gatesDone === 6 ? 'done' : f.stage === 1 ? 'active' : ''],
        ['3', `Supply drop ${f.dropsDone}/2`, f.dropsDone === 2 ? 'done' : f.stage === 2 ? 'active' : ''],
        ['4', `Slalom ${f.pylonsDone}/8`, f.pylonsDone === 8 ? 'done' : f.stage === 3 ? 'active' : ''],
        ['5', 'Storm + land', f.phase === 'done' ? 'done' : f.stage === 4 ? 'active' : ''],
      ];
      els.checklist.innerHTML = items.map(([n, label, cls]) =>
        `<div class="check ${cls}"><span class="n">${n}</span>${label}</div>`).join('');

      // Drop cue: flash DROP NOW when the predicted impact lands in a zone.
      let cue = '';
      if (f.stage === 2 && !f.onGround && f.cratesLeft > 0) {
        const imp = predictDropImpact();
        for (let i = 0; i < DROP_ZONES.length; i++) {
          if (f.drops[i] !== 'pending') continue;
          const d = Math.hypot(imp.x - DROP_ZONES[i].x, imp.z - DROP_ZONES[i].z);
          if (d < DROP_ZONES[i].radius + 6) { cue = `DROP NOW: ${DROP_ZONES[i].name} (X)`; break; }
          if (imp.z > DROP_ZONES[i].z && imp.z - DROP_ZONES[i].z < 320) {
            cue = `${DROP_ZONES[i].name} IN ${Math.max(1, Math.round((imp.z - DROP_ZONES[i].z) / Math.max(1, f.speed)))}s. Hold X ready`;
          }
        }
      }
      els.dropCue.textContent = cue;
      els.dropCue.classList.toggle('show', !!cue);

      if (flight.time - lastBannerAt > 4) els.banner.classList.remove('show');
      drawMinimap();
      drawAttitude();
      drawCompass();
    },
  };
}
