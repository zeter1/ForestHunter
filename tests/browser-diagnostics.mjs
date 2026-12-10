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
