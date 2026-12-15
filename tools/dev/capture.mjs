// Dev capture: headless Edge (SwiftShader) over CDP, waits real time, then screenshots.
// Usage: node tools/dev/capture.mjs <url> <out.png> [waitMs] [w] [h] [evalJsAfterLoad] [evalJsAfterShot]
import { spawn } from 'node:child_process';
import { writeFileSync, rmSync, mkdtempSync, readdirSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const [url, out, waitMs = '12000', w = '1600', h = '900', js = '', js2 = ''] = process.argv.slice(2);
const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
// Each run makes a ~100 MB Edge profile; sweep ones left by crashed runs (older than 1 h).
for (const d of readdirSync(tmpdir())) {
  if (!d.startsWith('cap-')) continue;
  const p = join(tmpdir(), d);
  try { if (Date.now() - statSync(p).mtimeMs > 3600e3) rmSync(p, { recursive: true, force: true }); } catch {}
}
const prof = mkdtempSync(join(tmpdir(), 'cap-'));
const port = 9300 + Math.floor(Math.random() * 500);
// CAPTURE_GPU=1: the real graphics card (D3D11) instead of SwiftShader, which can't finish the club's shader warm-up.
const gl = process.env.CAPTURE_GPU
  ? ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist']
  : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
const edge = spawn(EDGE, [
  '--headless=new', ...gl,
  '--no-first-run', `--user-data-dir=${prof}`, `--remote-debugging-port=${port}`, `--window-size=${w},${h}`, 'about:blank',
], { stdio: 'ignore' }); // Edge's helper processes would hold piped output open and keep this script alive
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let targets;
for (let i = 0; i < 50; i++) {
  try { targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json(); if (targets.find((t) => t.type === 'page')) break; } catch {}
  await sleep(200);
}
const page = targets.find((t) => t.type === 'page');
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener('open', r));
let id = 0; const pending = new Map(); const logs = [];
ws.addEventListener('message', (e) => {
  const m = JSON.parse(e.data);
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
  if (m.method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(m.params.type))
    logs.push(m.params.type + ': ' + m.params.args.map((a) => a.value ?? a.description).join(' '));
  if (m.method === 'Runtime.exceptionThrown') logs.push('EXC: ' + m.params.exceptionDetails.exception?.description);
});
const send = (method, params = {}) => new Promise((r) => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
await send('Runtime.enable');
await send('Emulation.setDeviceMetricsOverride', { width: +w, height: +h, deviceScaleFactor: 1, mobile: false });
await send('Page.navigate', { url });
await sleep(+waitMs);
if (js) {
  const r = await send('Runtime.evaluate', { expression: js, awaitPromise: true, returnByValue: true });
  console.log('eval:', JSON.stringify(r.result?.result?.value ?? r.result));
  await sleep(2500);
}
// A busy GPU can fail a capture: report why and try again.
let shot;
for (let i = 0; i < 3 && !shot?.result?.data; i++) {
  shot = await Promise.race([send('Page.captureScreenshot', { format: 'png' }), sleep(30000).then(() => ({ error: 'timed out' }))]);
  if (!shot?.result?.data) { console.log('capture failed:', JSON.stringify(shot?.error ?? shot)); await sleep(2000); }
}
if (shot?.result?.data) writeFileSync(out, Buffer.from(shot.result.data, 'base64'));
if (js2) {
  const r2 = await send('Runtime.evaluate', { expression: js2, awaitPromise: true, returnByValue: true });
  console.log('eval2:', JSON.stringify(r2.result?.result?.value ?? r2.result));
}
console.log(logs.slice(0, +(process.env.CAPTURE_LOGS || 15)).join('\n'));
ws.close();
const exited = new Promise((r) => edge.once('exit', r));
edge.kill();
await Promise.race([exited, sleep(5000)]);
// Edge's helper processes hold files for a moment after the main one exits.
for (let i = 0; i < 10; i++) {
  try { rmSync(prof, { recursive: true, force: true }); break; } catch { await sleep(500); }
}
process.exit(0);
