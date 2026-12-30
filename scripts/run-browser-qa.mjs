import { spawn } from 'node:child_process';
import { appendFileSync, mkdirSync, mkdtempSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const base = resolve(root, process.env.QA_OUTPUT || 'qa-output/browser');
mkdirSync(base, { recursive: true });
const out = mkdtempSync(join(base, 'run-'));
const serverLog = join(out, 'http.log');
// Random natural hunts are diagnostic only. The default CI gate uses bounded,
// reproducible integration fixtures and preserves all previous suites.
const coreOnly = process.argv.includes('--actor-core-contact');
const verticalOnly = process.argv.includes('--actor-vertical-contact');
const suites = (coreOnly || verticalOnly || process.argv.includes('--actor-camera-integrity')) ? ['actor-camera-integrity-browser'] :
  process.argv.includes('--actor-attack-exit') ? ['actor-attack-exit-browser'] :
  process.argv.includes('--boar-relaxed-death') ? ['boar-relaxed-death-browser'] :
  process.argv.includes('--boar-death-trap') ? ['boar-death-trap-browser'] :
  process.argv.includes('--death-blood') ? ['death-blood-browser'] :
  process.argv.includes('--fx-terrain-integrity') ? ['fx-terrain-integrity-browser'] :
  process.argv.includes('--actor-charge-integrity') ? ['actor-charge-integrity-browser'] :
  process.argv.includes('--boar-movement-integrity') ? ['boar-movement-integrity-browser'] :
  process.argv.includes('--knockback-temporal') ? ['knockback-temporal-browser'] :
  process.argv.includes('--knockback-integrity') ? ['knockback-integrity-browser'] :
  process.argv.includes('--spawn-integrity') ? ['spawn-integrity-browser'] :
  process.argv.includes('--boar-support') ? ['boar-support-browser'] :
  process.argv.includes('--world-integrity') ? ['world-integrity-browser'] :
  process.argv.includes('--light-variants') ? ['light-variants-browser'] :
  process.argv.includes('--forest-shader') ? ['forest-shader-browser'] :
  process.argv.includes('--cold-start') ? ['cold-start-browser'] :
  process.argv.includes('--gpu-performance') ? ['gpu-performance-browser'] :
  process.argv.includes('--ultra-graphics') ? ['ultra-graphics-browser'] :
  process.argv.includes('--model-animation-visual') ? ['model-animation-visual-browser'] :
  process.argv.includes('--post-processing-visual') ? ['post-processing-visual-browser'] :
  process.argv.includes('--materials-visual') ? ['materials-visual-browser'] :
  process.argv.includes('--vegetation-visual') ? ['vegetation-visual-browser'] :
  process.argv.includes('--volumetric-visual') ? ['volumetric-visual-browser'] :
  process.argv.includes('--weather-visual') ? ['weather-visual-browser'] :
  process.argv.includes('--lighting-visual') ? ['lighting-visual-browser'] :
  process.argv.includes('--terrain-visual') ? ['terrain-visual-browser'] :
  process.argv.includes('--field') ? ['field-browser'] :
  process.argv.includes('--combat') ? ['combat-browser'] :
  process.argv.includes('--weapon-visual') ? ['weapon-visual-browser'] :
  process.argv.includes('--boar-visual') ? ['boar-visual-browser'] :
  process.argv.includes('--natural') ? ['natural-hunt'] :
  process.argv.includes('--audio') ? ['audio-browser'] :
  process.argv.includes('--pointer-lock') ? ['pointer-lock-browser'] :
  process.argv.includes('--shop') ? ['shop-browser'] :
  process.argv.includes('--progression') ? ['progression-browser'] :
  process.argv.includes('--lifecycle') ? ['lifecycle-browser'] :
  process.argv.includes('--localization') ? ['localization-browser'] :
  process.argv.includes('--performance-input') ? ['performance-input-browser'] :
  process.argv.includes('--performance') ? ['performance-browser'] :
  ['combat-browser', 'menu-browser', 'progression-browser', 'shop-browser', 'lifecycle-browser', 'localization-browser', 'performance-browser', 'performance-input-browser', 'field-browser'];
const python = process.env.PYTHON || (process.platform === 'win32' ? 'python' : 'python3');

// Bind only to loopback and let the OS choose a free port; a threaded
// server with a larger queue avoids dropping bursts of module requests.
const serverCode = [
  'from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler',
  'class Server(ThreadingHTTPServer):',
  '    request_queue_size = 64',
  'with Server(("127.0.0.1", 0), SimpleHTTPRequestHandler) as server:',
  '    print("FOREST_READY http://127.0.0.1:%s/" % server.server_port, flush=True)',
  '    server.serve_forever()',
].join('\n');
const server = spawn(python, ['-u', '-c', serverCode], { cwd: root, windowsHide: true });
let active;
let interrupted = false;
function interrupt() {
  interrupted = true;
  process.exitCode = 1;
  active?.kill();
  server.kill();
}
process.once('SIGINT', interrupt);
process.once('SIGTERM', interrupt);

function waitForServer() {
  return new Promise((ok, fail) => {
    let output = '';
    let settled = false;
    const finish = (error, url) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      error ? fail(error) : ok(url);
    };
    const timer = setTimeout(() => finish(new Error('HTTP server startup timed out')), 15000);
    server.on('error', error => {
      appendFileSync(serverLog, String(error) + '\n');
      finish(error);
    });
    server.on('exit', (code, signal) =>
      finish(new Error(`HTTP server stopped: ${code ?? signal}`)));
    server.stdout.on('data', chunk => {
      appendFileSync(serverLog, chunk);
      if (settled) return;
      output += chunk;
      const match = output.match(/FOREST_READY (http:\/\/127\.0\.0\.1:\d+\/)/);
      if (match) finish(null, match[1]);
    });
    server.stderr.on('data', chunk => appendFileSync(serverLog, chunk));
  });
}

function runSuite(name, url) {
  const dir = join(out, name);
  mkdirSync(dir, { recursive: true });
  const log = join(dir, 'browser.log');
  const env = {
    ...process.env,
    FOREST_URL: url,
    QA_OUTPUT: dir,
    ...(coreOnly && name === 'actor-camera-integrity-browser' ? { FOREST_CAMERA_CORE_ONLY: '1' } : {}),
    ...(verticalOnly && name === 'actor-camera-integrity-browser' ? { FOREST_CAMERA_VERTICAL_ONLY: '1' } : {}),
  };
  return new Promise(resolveResult => {
    const child = spawn(process.execPath, [join('tests', name + '.mjs')], {
      cwd: root, env, windowsHide: true,
    });
    active = child;
    const write = (chunk, stream) => {
      appendFileSync(log, chunk);
      stream.write(chunk);
    };
    child.stdout.on('data', chunk => write(chunk, process.stdout));
    child.stderr.on('data', chunk => write(chunk, process.stderr));
    child.on('error', error => write(String(error) + '\n', process.stderr));
    child.on('close', (code, signal) => {
      active = undefined;
      const result = code === 0 && !signal ? 'PASS' : 'FAIL';
      appendFileSync(log, `\n${result}: exit=${code}, signal=${signal}\n`);
      resolveResult({ name, result, code, signal });
    });
  });
}

const results = [];
try {
  const url = await waitForServer();
  const response = await fetch(url, { signal: AbortSignal.timeout(10000) });
  if (!response.ok) throw new Error(`HTTP readiness failed: ${response.status}`);
  console.log('Browser QA:', url, '\nArtifacts:', out);
  for (const name of suites) {
    if (interrupted || server.exitCode !== null || server.signalCode !== null) {
      throw new Error('HTTP server interrupted or stopped before suite ' + name);
    }
    console.log('\n=== ' + name + ' ===');
    results.push(await runSuite(name, url));
  }
  if (results.length !== suites.length || results.some(r => r.result !== 'PASS')) process.exitCode = 1;
} catch (error) {
  console.error(error);
  process.exitCode = 1;
} finally {
  if (server.exitCode === null && server.signalCode === null) server.kill();
  appendFileSync(join(out, 'summary.json'), JSON.stringify(results, null, 2) + '\n');
  console.table(results);
}
