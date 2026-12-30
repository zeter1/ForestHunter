'use strict';
// Build the public files only. No account access or network required.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const vm = require('node:vm');
const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file));
const sha = data => crypto.createHash('sha256').update(data).digest('hex');
let html = read('index.html').toString();
const revision = html.match(/<meta name="game-version"[^>]+data-revision="(\d+)">/)?.[1];
const tag = /<script src="(src\/[\w/-]+\.js)"><\/script>/g;
const scripts = [...html.matchAll(tag)].map(m => m[1]);
if (!revision || !scripts.length || new Set(scripts).size !== scripts.length)
  throw Error('Check game-version and script tags');

const assets = ['src/styles/menu.css', 'src/styles/hud.css', 'src/styles/shop.css', 'src/assets/forest.svg', 'src/assets/forest-mark.svg','src/assets/guard-post.webp', 'src/assets/opera-gestures.png',
  'src/assets/surface-impact-atlas.png', 'src/assets/surface-impact-atlas-local.js'];
const iconDirs = ['src/assets/upgrade-icons/', 'src/assets/hud-icons/'];
for (const icons of iconDirs) {
  for (const name of fs.readdirSync(path.join(root, icons)).sort()) {
    if (/^[\w-]+\.png$/.test(name)) assets.push(icons + name);
  }
}
const files = new Map([...scripts, ...assets].map(file => [file, read(file)]));
const workerSource = read('src/game/offline-worker.js').toString();
const id = sha(JSON.stringify([sha(html), sha(workerSource), sha(read('scripts/build-ucoz.cjs')),
  ...Array.from(files, ([name, data]) => [name, sha(data)])])).slice(0, 12);
const release = 'v' + id; // uCoz accepts up to 15 characters.
const prefix = release + '/';
const bundle = prefix + 'game.js';
const map = Object.fromEntries(scripts.map(file => [file, bundle]));
for (const file of assets) map[file] = prefix + path.basename(file);
map['index.html'] = 'index.html';
if (new Set(Object.values(map)).size !== assets.length + 2) throw Error('Duplicate upload names');

function patch(text) {
  for (const icons of iconDirs) text = text.replaceAll(icons, prefix);
  text = text.replaceAll('../assets/forest.svg', map['src/assets/forest.svg']);
  for (const file of assets) text = text.replaceAll(file, map[file]);
  if (text.includes('src/') || text.includes('../assets/')) throw Error('Unmapped asset path');
  return text;
}

// The cached page may update before interaction, never during a hunt.
function checkVersion() {
  // A controlled tab keeps a complete snapshot while its update installs.
  if (navigator.serviceWorker?.controller?.scriptURL === new URL('fh-sw.js', location.href).href) return;
  const current = document.querySelector('meta[name="game-version"]').dataset.build;
  const url = new URL(location.href);
  let active = true;
  const stop = () => { active = false; };
  addEventListener('pointerdown', stop, {once:true});
  addEventListener('keydown', stop, {once:true});
  const request = new URL('index.html', url);
  request.searchParams.set('check', Date.now());
  fetch(request, {cache:'no-store'}).then(r => r.ok ? r.text() : '').then(text => {
    const latest = text.match(/data-build="([a-f0-9]{12})"/)?.[1];
    if (active && latest && latest !== current && url.searchParams.get('v') !== latest) {
      url.searchParams.set('v', latest);
      location.replace(url.href);
    }
  }).catch(e => console.warn('Forest Hunter: проверка версии недоступна', e.name));
}

const output = {};
for (const file of assets) {
  const data = files.get(file);
  // CSS and its images share one directory in the published package.
  output[map[file]] = file.endsWith('.css') ? data.toString().replace(/\.\.\/assets\/([\w./-]+)/g, (_, name) => {
    const target = map['src/assets/' + name];
    if (!target || target === bundle) throw Error('Unmapped CSS asset in ' + file + ': ' + name);
    return path.basename(target);
  }) : data;
}
output[bundle] = patch(scripts.map(file => files.get(file).toString()).join('\n;\n'));
new vm.Script(output[bundle]);
let first = true;
html = patch(html.replace(tag, () => {
  if (!first) return '';
  first = false;
  return '<script src="' + bundle + '"></script>';
}));
output['index.html'] = html.replace(/data-revision="\d+">/, match =>
  match.slice(0,-1) + ' data-build="' + id + '">\n<script>(' + checkVersion + ')()</script>');

// The worker must be beside index.html to cover the game directory.
const offlineFiles = Object.fromEntries(Object.entries(output).map(([name, data]) => [name, sha(data)]));
output['fh-sw.js'] = "'use strict';\nconst BUILD='" + id + "', FILES=" +
  JSON.stringify(offlineFiles) + ';\n' + workerSource;
new vm.Script(output['fh-sw.js']);

const dir = path.join(root, 'qa-output', 'ucoz', 'r' + revision + '-' + id);
const site = path.join(dir, 'site');
const hashes = Object.fromEntries(Object.entries(output).map(([name, data]) => [name, sha(data)]));
const manifest = JSON.stringify({revision, id, map, hashes}, null, 2);
fs.mkdirSync(path.join(site, release), {recursive:true});
function save(file, data) {
  if (!fs.existsSync(file)) fs.writeFileSync(file, data, {flag:'wx'});
  if (sha(fs.readFileSync(file)) !== sha(data)) throw Error('Changed output: ' + file);
}
save(path.join(dir, 'manifest.json'), manifest);
for (const [file, data] of Object.entries(output)) save(path.join(site, file), data);
const actual = fs.readdirSync(site, {recursive:true}).map(f => f.replaceAll('\\','/'));
if (actual.some(f => f !== release && !Object.hasOwn(output, f))) throw Error('Unexpected site files');
console.log(site, Object.keys(output).length, 'files');
console.log('1.', release, '->', Object.keys(output).length - 2, 'files');
console.log('2. index.html and fh-sw.js -> game root (worker last)');
