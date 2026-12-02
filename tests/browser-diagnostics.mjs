import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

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
