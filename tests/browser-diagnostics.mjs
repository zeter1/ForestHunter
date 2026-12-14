import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

// Local QA must not capture the desktop cursor. GitHub CI retains native
// Pointer Lock coverage; synthetic lock covers only game state transitions.
export const nativePointerLock = process.env.GITHUB_ACTIONS === 'true' &&
  process.env.FOREST_SAFE_POINTER_LOCK !== '1';

export async function installSafePointerLock(context, force=false) {
  if(nativePointerLock&&!force)return;
  await context.addInitScript(()=>{
    let locked=null;
    Object.defineProperty(document,'pointerLockElement',{configurable:true,get:()=>locked});
    const change=()=>queueMicrotask(()=>document.dispatchEvent(new Event('pointerlockchange')));
    Element.prototype.requestPointerLock=function(){locked=this;change();return Promise.resolve();};
    document.exitPointerLock=()=>{locked=null;change();};
  });
}

export function observePage(page, errors) {
  page.on('pageerror', error => {
    errors.push(error.message);
    console.error('PAGEERROR', error.message);
  });
  page.on('requestfailed', request =>
    console.error('REQUESTFAILED', request.url(), request.failure()?.errorText));
  page.on('console', message => {
    if (['error', 'warning'].includes(message.type())) {
      console.error('CONSOLE', message.type(), message.text());
    }
  });
}

// Opt-in matched RF04 profile; keep existing CI launch and seed defaults.
export function combatQAArgs(defaultArgs) {
  return process.env.FOREST_COMBAT_HARDWARE==='1'
    ? defaultArgs.map(arg=>arg==='--enable-unsafe-swiftshader'?'--use-angle=d3d11':arg).concat('--disable-software-rasterizer')
    : defaultArgs;
}
export async function installCombatQASeed(page, defaultSeed) {
  const seed=process.env.FOREST_COMBAT_SEED===undefined?defaultSeed:Number(process.env.FOREST_COMBAT_SEED)>>>0;
  console.log('Combat QA seed:',seed===undefined?'uncontrolled':seed);
  if(seed!==undefined)await page.addInitScript(initial=>{
    let seed=initial;Math.random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
  },seed);
}
export const combatRendererHook=`window.__rf04RendererProof=()=>{const gl=renderer.getContext(),e=gl.getExtension('WEBGL_debug_renderer_info');return {unmasked:!!e,renderer:e?gl.getParameter(e.UNMASKED_RENDERER_WEBGL):gl.getParameter(gl.RENDERER)};};`;
export async function reportCombatRenderer(page,browser) {
  const proof=await page.evaluate(()=>window.__rf04RendererProof());
  console.log('Combat QA Chromium:',browser.version(),'WebGL renderer:',JSON.stringify(proof));
  if(process.env.FOREST_COMBAT_HARDWARE==='1'&&(!proof.unmasked||!/ANGLE.*D3D11|ANGLE.*Direct3D11/i.test(proof.renderer)||/swiftshader|software|basic render|llvmpipe/i.test(proof.renderer)))
    throw Error('Expected hardware D3D11: '+JSON.stringify(proof));
}

// Optional matched RF05 actor profile. Default launch and world seeds stay intact.
export function actorQAArgs(defaultArgs) {
  return process.env.FOREST_ACTOR_HARDWARE==='1'
    ? defaultArgs.map(arg=>arg==='--enable-unsafe-swiftshader'?'--use-angle=d3d11':arg).concat('--disable-software-rasterizer')
    : defaultArgs;
}
export const actorRendererHook=combatRendererHook.replace('__rf04RendererProof','__rf05RendererProof');
export async function reportActorRenderer(page,browser) {
  const proof=await page.evaluate(()=>window.__rf05RendererProof());
  console.log('Actor QA Chromium:',browser.version(),'WebGL renderer:',JSON.stringify(proof));
  if(process.env.FOREST_ACTOR_HARDWARE==='1'&&(!proof.unmasked||!/ANGLE.*D3D11|ANGLE.*Direct3D11/i.test(proof.renderer)||/swiftshader|software|basic render|llvmpipe/i.test(proof.renderer)))
    throw Error('Expected hardware D3D11: '+JSON.stringify(proof));
  return proof;
}

// Best effort only: screenshot errors must never replace the original failure.
export async function captureBrowserFailure(browser, label) {
  try {
    const out = process.env.QA_OUTPUT || 'qa-output';
    mkdirSync(out, { recursive: true });
    const pages = browser.contexts().flatMap(context => context.pages());
    if (!pages.length) console.error('No open page for failure screenshot:', label);
    for (const [index, page] of pages.entries()) {
      try {
        await page.screenshot({ path: join(out, `${label}-failure-${index + 1}.png`), timeout: 5000 });
      } catch (error) {
        console.error('Failure screenshot unavailable:', error.message);
      }
    }
  } catch (error) {
    console.error('Failure diagnostics unavailable:', error.message);
  }
}
