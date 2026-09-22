import { mkdir, readFile, writeFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";

const [specPath] = process.argv.slice(2);
const spec = JSON.parse(await readFile(specPath, "utf8"));

await mkdir(spec.outputDir, { recursive: true });

const consoleErrors = [];
const recordConsoleError = (text) => {
  if (consoleErrors.length >= 50) return;

  consoleErrors.push(text.slice(0, 2000));
};

const STEP_HANDLERS = {
  goto: (page, target) => page.goto(target, { waitUntil: "load" }),
  click: (page, selector) => page.locator(selector).first().click(),
  fill: (page, fill) => page.locator(fill.selector).first().fill(fill.text),
  press: (page, key) => page.keyboard.press(key),
  hover: (page, selector) => page.locator(selector).first().hover(),
  waitFor: async (page, waitFor) => {
    if (waitFor.selector !== undefined) await page.waitForSelector(waitFor.selector);
    if (waitFor.url !== undefined) await page.waitForURL(waitFor.url);
    if (waitFor.ms !== undefined) await page.waitForTimeout(waitFor.ms);
  },
  scroll: async (page, scroll) => {
    if (scroll.selector !== undefined) {
      await page.locator(scroll.selector).first().scrollIntoViewIfNeeded();
    }
    if (scroll.y !== undefined) {
      await page.evaluate((offset) => {
        window.scrollTo(0, offset);
      }, scroll.y);
    }
  },
  screenshot: (page, screenshot) =>
    page.screenshot({ path: screenshot.path, fullPage: spec.fullPage }),
};

const runStep = async (page, step) => {
  const [key] = Object.keys(step);
  const handler = STEP_HANDLERS[key];

  if (handler !== undefined) await handler(page, step[key]);
};

const capture = async (browser) => {
  const context = await browser.newContext({
    viewport: spec.viewport,
    colorScheme: spec.colorScheme,
    deviceScaleFactor: spec.deviceScaleFactor,
    ...(spec.storageStatePath === undefined ? {} : { storageState: spec.storageStatePath }),
  });
  const page = await context.newPage();
  page.on("console", (message) => {
    if (message.type() === "error") recordConsoleError(message.text());
  });
  page.on("pageerror", (error) => {
    recordConsoleError(error.message);
  });

  await page.goto(spec.target, { waitUntil: "load" });
  for (const step of spec.steps) {
    await runStep(page, step);
  }

  return {
    files: spec.steps
      .filter((step) => "screenshot" in step)
      .map((step) => ({ name: step.screenshot.name, path: step.screenshot.path })),
    finalUrl: page.url(),
  };
};

const withDeadline = (work, timeoutMs) =>
  new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`Timeout: the capture did not finish within ${timeoutMs}ms.`));
    }, timeoutMs);
    work.then(resolve, reject).finally(() => {
      clearTimeout(timer);
    });
  });

const { chromium } = await import(pathToFileURL(`${spec.packagePath}/index.mjs`).href);
const browser = await chromium.launch({ headless: true, args: spec.launchArgs });

try {
  const captured = await withDeadline(capture(browser), spec.timeoutMs);

  await writeFile(
    `${spec.outputDir}/result.json`,
    JSON.stringify({ ...captured, consoleErrors }),
  );
} catch (error) {
  const message = error instanceof Error ? error.message : String(error);

  await writeFile(
    `${spec.outputDir}/result.json`,
    JSON.stringify({ files: [], consoleErrors, finalUrl: spec.target, error: message }),
  );
  process.stderr.write(`${message}\n`);
  process.exitCode = 1;
} finally {
  await browser.close();
}
