// playtest.mjs — browser playtest for Senja Express (Playwright + Chromium).
// Serves the game over HTTP, loads each ?shot= pose, checks for console
// errors and non-local requests, verifies G.state values, runs the full
// sortie with the in-page autopilot, and takes the 4 final screenshots.
// Run: node playtest.mjs [shot|sortie|shots]
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import { writeFileSync, existsSync, mkdirSync } from 'node:fs';

const ROOT = new URL('.', import.meta.url).pathname;
const PORT = 8931;
const SHOTS = [
  { name: '1-play.jpg', query: '?shot=play&seed=7' },
  { name: '2-drop.jpg', query: '?shot=drop&seed=7' },
  { name: '3-storm.jpg', query: '?shot=storm&seed=7' },
  { name: '4-end.jpg', query: '?shot=end&seed=7' },
];

function serve() {
  const proc = spawn('node', ['serve.ts'], {
    cwd: ROOT, env: { ...process.env, PORT: String(PORT) }, stdio: 'pipe',
  });
  return proc;
}

async function newPage(browser) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const errors = [];
  const nonLocal = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('request', (r) => {
    const u = r.url();
    if (!u.startsWith(`http://localhost:${PORT}`) && !u.startsWith('data:') && !u.startsWith('blob:')) {
      nonLocal.push(u);
    }
  });
  return { page, errors, nonLocal };
}

const mode = process.argv[2] || 'shots';
const server = serve();
await new Promise((r) => setTimeout(r, 1200));
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
try {
  if (mode === 'sortie' || mode === 'all') {
    const { page, errors, nonLocal } = await newPage(browser);
    await page.goto(`http://localhost:${PORT}/game/?seed=7`, { waitUntil: 'load' });
    await page.waitForFunction(() => window.__gameReady, null, { timeout: 20000 });
    await page.evaluate(() => { window.G.auto(true); });
    // Step the simulation in 60-frame chunks until the sortie ends.
    let state = null;
    for (let i = 0; i < 40; i++) {
      await page.evaluate(() => window.G.step(360));
      state = await page.evaluate(() => window.G.state());
      if (state.phase === 'done' || state.phase === 'crashed') break;
    }
    console.log('SORTIE (browser):', JSON.stringify(state));
    await page.screenshot({ path: `${ROOT}screenshots/0-sortie-end.jpg`, type: 'jpeg', quality: 88 });
    console.log('console errors:', errors.length ? errors : 'none');
    console.log('non-local requests:', nonLocal.length ? nonLocal : 'none');
    await page.close();
  }
  if (mode === 'shots' || mode === 'all') {
    for (const s of SHOTS) {
      const { page, errors, nonLocal } = await newPage(browser);
      await page.goto(`http://localhost:${PORT}/game/${s.query}`, { waitUntil: 'load' });
      await page.waitForFunction(() => window.__shotReady, null, { timeout: 20000 });
      await page.waitForTimeout(600);
      const state = await page.evaluate(() => window.G.state());
      await page.screenshot({ path: `${ROOT}screenshots/${s.name}`, type: 'jpeg', quality: 88 });
      console.log(s.name, 'state:', JSON.stringify(state), '| errors:', errors.length ? errors : 'none', '| nonlocal:', nonLocal.length);
      await page.close();
    }
  }
  if (mode === 'shot') {
    const q = process.argv[3] || '?shot=play&seed=7';
    const { page, errors, nonLocal } = await newPage(browser);
    await page.goto(`http://localhost:${PORT}/game/${q}`, { waitUntil: 'load' });
    await page.waitForFunction(() => window.__shotReady, null, { timeout: 20000 });
    await page.waitForTimeout(600);
    console.log('state:', JSON.stringify(await page.evaluate(() => window.G.state())));
    console.log('errors:', errors.length ? errors : 'none', '| nonlocal:', nonLocal.length);
    await page.screenshot({ path: '/tmp/bfg-v2-shot.jpg', type: 'jpeg', quality: 88 });
    await page.close();
  }
} finally {
  await browser.close();
  server.kill();
}
console.log('playtest done');
