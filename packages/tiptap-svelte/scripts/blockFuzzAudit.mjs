import { existsSync, readdirSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { auditBlocks } from "./blockFuzzChecks.mjs";

const USAGE = `Usage: node packages/tiptap-svelte/scripts/blockFuzzAudit.mjs --url <storybook> [options]

  --url        Storybook base URL, for example http://localhost:6006 (required)
  --from       First seed (default 0)
  --to         Last seed, inclusive (default 99)
  --count      Blocks per gallery page (default 12)
  --widths     Comma-separated widths (default 320,400,560,720)
  --modes      Comma-separated modes (default realistic,chaos)
  --themes     Comma-separated themes (default light,dark)
  --story      Gallery story id (default tiptap-block-ui-fuzz--gallery)
  --out        Output directory (default a fresh folder in the system temp dir)
  --shots      Most screenshots to keep (default 400)
  --headed     Show the browser`;

const TALL_RATIO = 2;
const TALL_FLOOR = 1000;
const TARGET_MIN = 24;
const RENDER_TIMEOUT = 90_000;
const ARGS_TIMEOUT = 15_000;

const { values: options } = parseArgs({
  options: {
    url: { type: "string" },
    from: { type: "string", default: "0" },
    to: { type: "string", default: "99" },
    count: { type: "string", default: "12" },
    widths: { type: "string", default: "320,400,560,720" },
    modes: { type: "string", default: "realistic,chaos" },
    themes: { type: "string", default: "light,dark" },
    story: { type: "string", default: "tiptap-block-ui-fuzz--gallery" },
    out: { type: "string" },
    shots: { type: "string", default: "400" },
    headed: { type: "boolean", default: false },
    help: { type: "boolean", default: false },
  },
});

if (options.help || !options.url) {
  process.stdout.write(`${USAGE}\n`);
  process.exit(options.help ? 0 : 1);
}

const list = (value) =>
  value
    .split(",")
    .map((entry) => entry.trim())
    .filter(Boolean);

const config = {
  base: options.url.replace(/\/$/u, ""),
  from: Number(options.from),
  to: Number(options.to),
  count: Math.max(1, Number(options.count)),
  widths: list(options.widths).map(Number),
  modes: list(options.modes),
  themes: list(options.themes),
  story: options.story,
  out: options.out ?? join(tmpdir(), `block-fuzz-audit-${Date.now()}`),
  shots: Number(options.shots),
  headed: options.headed,
};

const repoRoot = (dir) => {
  if (existsSync(join(dir, "node_modules", ".pnpm"))) return dir;

  const parent = dirname(dir);

  if (parent === dir) throw new Error("Could not find node_modules/.pnpm above this script");

  return repoRoot(parent);
};

const versionOf = (name) =>
  name
    .replace(/^@playwright\+test@/u, "")
    .split(/[._-]/u)
    .map(Number);

const newest = (left, right) => {
  const [a, b] = [versionOf(left), versionOf(right)];
  const index = a.findIndex((part, position) => part !== b[position]);

  return index === -1 || (a[index] ?? 0) > (b[index] ?? 0) ? left : right;
};

const loadPlaywright = () => {
  const store = join(repoRoot(dirname(fileURLToPath(import.meta.url))), "node_modules", ".pnpm");
  const candidates = readdirSync(store).filter((name) => name.startsWith("@playwright+test@"));

  if (candidates.length === 0) throw new Error(`No @playwright/test install in ${store}`);

  const entry = join(store, candidates.reduce(newest), "node_modules", "playwright", "index.mjs");

  return import(pathToFileURL(entry).href);
};

const storyUrl = ({ width, mode, theme }, seed, count = config.count) =>
  `${config.base}/iframe.html?id=${config.story}&viewMode=story&args=seed:${seed};count:${count};width:${width};mode:${mode};theme:${theme}`;

const pageKey = ({ width, mode, theme }, seed) =>
  `${mode}:${seed}:${config.count}:${width}:${theme}`;

const waitForPage = (page, key, timeout = RENDER_TIMEOUT) =>
  page.waitForSelector(`[data-fuzz-gallery][data-fuzz-page="${key}"]`, { timeout }).then(
    () => true,
    () => false,
  );

const settle = (page) =>
  page.evaluate(async () => {
    const images = [...document.querySelectorAll("[data-fuzz-gallery] img")];

    for (const image of images) image.loading = "eager";

    await Promise.all(
      images.map((image) =>
        image.complete
          ? undefined
          : new Promise((resolve) => {
              image.addEventListener("load", resolve, { once: true });
              image.addEventListener("error", resolve, { once: true });
              setTimeout(resolve, 3000);
            }),
      ),
    );
    await document.fonts.ready;
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  });

const updateArgs = (page, updatedArgs) =>
  page.evaluate(
    ({ storyId, args }) => {
      const preview = window.__STORYBOOK_PREVIEW__;
      const channel = window.__STORYBOOK_ADDONS_CHANNEL__ ?? preview?.channel;

      if (typeof preview?.onUpdateArgs === "function") {
        preview.onUpdateArgs({ storyId, updatedArgs: args });

        return true;
      }
      if (!channel) return false;

      channel.emit("updateStoryArgs", { storyId, updatedArgs: args });

      return true;
    },
    { storyId: config.story, args: updatedArgs },
  );

const showSeeds = async (page, combo, seed) => {
  const key = pageKey(combo, seed);
  const updated = await updateArgs(page, { seed });

  if (updated && (await waitForPage(page, key, ARGS_TIMEOUT))) return settle(page);

  await page.goto(storyUrl(combo, seed), { waitUntil: "domcontentloaded" });

  if (!(await waitForPage(page, key))) throw new Error(`Gallery never rendered ${key}`);

  return settle(page);
};

const nodeTypeOf = (violation) => violation.nodeType ?? "unknown";

const summarize = (violations) => {
  const byRule = {};
  const byNode = {};

  for (const violation of violations) {
    byRule[violation.rule] = (byRule[violation.rule] ?? 0) + 1;
    byNode[`${violation.rule} ${nodeTypeOf(violation)}`] =
      (byNode[`${violation.rule} ${nodeTypeOf(violation)}`] ?? 0) + 1;
  }

  const sorted = (counts) => Object.entries(counts).sort(([, left], [, right]) => right - left);

  return { total: violations.length, byRule: sorted(byRule), byRuleAndNode: sorted(byNode) };
};

const summaryText = (summary, blocks) =>
  [
    `Audited ${blocks} rendered blocks, found ${summary.total} violations.`,
    "",
    "By rule:",
    ...summary.byRule.map(([rule, count]) => `  ${String(count).padStart(6)}  ${rule}`),
    "",
    "By rule and node type:",
    ...summary.byRuleAndNode.map(([key, count]) => `  ${String(count).padStart(6)}  ${key}`),
  ].join("\n");

const combos = config.widths.flatMap((width) =>
  config.themes.flatMap((theme) => config.modes.map((mode) => ({ width, theme, mode }))),
);

const seedStarts = Array.from(
  { length: Math.max(0, Math.ceil((config.to - config.from + 1) / config.count)) },
  (_, index) => config.from + index * config.count,
);

const pageViolation = (combo, batch, rule, message) => ({
  ...combo,
  seed: batch.seed,
  seeds: [batch.seed, batch.seed + config.count - 1],
  rule,
  nodeType: "page",
  message: message.slice(0, 500),
});

const watchPage = (page, combo, state) => {
  const batch = { seed: config.from };

  page.on("console", (message) => {
    if (!["error", "warning"].includes(message.type())) return;

    state.violations.push(
      pageViolation(
        combo,
        batch,
        message.type() === "error" ? "console-error" : "console-warning",
        message.text(),
      ),
    );
  });
  page.on("pageerror", (error) => {
    state.violations.push(
      pageViolation(combo, batch, "page-error", String(error?.message ?? error)),
    );
  });

  return batch;
};

const screenshot = async (page, combo, violation, state) => {
  const key = `${violation.mode}-${combo.theme}-${combo.width}-${violation.seed}`;

  if (state.shots.has(key) || state.shots.size >= config.shots) return;

  state.shots.add(key);
  await page
    .locator(`[data-fuzz-seed="${violation.seed}"][data-fuzz-mode="${violation.mode}"]`)
    .first()
    .screenshot({ path: join(config.out, "shots", `${key}.png`) })
    .catch(() => state.shots.delete(key));
};

const writeSources = async (page, state) => {
  for (const key of state.pendingSources) {
    const [mode, seed] = key.split(":");
    const source = await page.evaluate(
      ([sourceMode, sourceSeed]) =>
        window.__blockFuzzSource?.({ seed: Number(sourceSeed), mode: sourceMode }),
      [mode, seed],
    );

    if (source) await writeFile(join(config.out, "sources", `${mode}-${seed}.jsx`), source);

    state.writtenSources.add(key);
  }

  state.pendingSources.clear();
};

const expandToggles = (page) =>
  page.evaluate(() => {
    const toggles = [
      ...document.querySelectorAll(
        "[data-fuzz-gallery] figure[data-type=uiChart] button[aria-controls][aria-expanded=false], [data-fuzz-gallery] button[data-block-show-more][aria-expanded=false]",
      ),
    ].filter(
      (toggle) =>
        !toggle.closest("[inert]") &&
        toggle.getClientRects().length > 0 &&
        getComputedStyle(toggle).visibility === "visible",
    );

    for (const toggle of toggles) toggle.click();

    return toggles.length;
  });

const violationKey = ({ mode, seed, rule, selector }) => `${mode}:${seed}:${rule}:${selector}`;

const roundHeight = (value) => Math.round(value * 10) / 10;

const recordFrame = (state, combo, frame) => {
  const key = `${frame.mode}:${frame.seed}:${combo.theme}`;
  const byWidth = state.frames.get(key) ?? new Map();

  byWidth.set(combo.width, { ...frame, width: combo.width, theme: combo.theme });
  state.frames.set(key, byWidth);

  const source = `${frame.mode}:${frame.seed}`;

  if (frame.height > TALL_FLOOR && !state.writtenSources.has(source)) {
    state.pendingSources.add(source);
  }
};

const tallBlocks = (frames) =>
  [...frames.values()].flatMap((byWidth) => {
    const sized = [...byWidth.values()];
    const widest = sized.reduce((left, right) => (right.width > left.width ? right : left));

    return sized
      .filter(
        (frame) =>
          frame.width < widest.width &&
          frame.height > TALL_FLOOR &&
          frame.height > widest.height * TALL_RATIO,
      )
      .map((frame) => ({
        width: frame.width,
        theme: frame.theme,
        mode: frame.mode,
        seed: frame.seed,
        profile: frame.profile,
        rule: "tall-block",
        selector: frame.selector,
        nodeType: frame.nodeType,
        measured: {
          height: frame.height,
          widestWidth: widest.width,
          widestHeight: widest.height,
          ratio: roundHeight(frame.height / widest.height),
        },
        story: storyUrl(frame, frame.seed, 1),
      }));
  });

const record = async (page, combo, state, violation) => {
  const source = `${violation.mode}:${violation.seed}`;

  state.violations.push({ ...combo, ...violation, story: storyUrl(combo, violation.seed, 1) });

  if (!state.writtenSources.has(source)) state.pendingSources.add(source);

  await screenshot(page, combo, violation, state);
};

const auditCombo = async (browser, combo, state) => {
  const page = await browser.newPage({
    viewport: { width: Math.max(1024, combo.width + 120), height: 900 },
  });
  const batch = watchPage(page, combo, state);

  page.setDefaultTimeout(180_000);
  await page.goto(storyUrl(combo, config.from), { waitUntil: "domcontentloaded" });
  await waitForPage(page, pageKey(combo, config.from));

  for (const start of seedStarts) {
    batch.seed = start;

    await showSeeds(page, combo, start);

    const found = await page.evaluate(auditBlocks, {
      targetMin: TARGET_MIN,
      lastSeed: config.to,
      phase: "initial",
    });

    state.blocks += found.blocks;

    for (const frame of found.frames) recordFrame(state, combo, frame);
    for (const violation of found.violations) await record(page, combo, state, violation);

    if ((await expandToggles(page)) > 0) {
      await settle(page);

      const seen = new Set(found.violations.map(violationKey));
      const expanded = await page.evaluate(auditBlocks, {
        targetMin: TARGET_MIN,
        lastSeed: config.to,
        phase: "expanded",
      });
      const fresh = expanded.violations.filter((violation) => !seen.has(violationKey(violation)));

      for (const violation of fresh) {
        await record(page, combo, state, { ...violation, expanded: true });
      }
    }

    process.stdout.write(
      `\r${combo.mode} ${combo.theme} ${combo.width}px seeds ${start}+ · ${state.violations.length} violations   `,
    );
  }

  await writeSources(page, state);
  await page.close();
};

const run = async () => {
  const { chromium } = await loadPlaywright();
  const browser = await chromium.launch({ headless: !config.headed });
  const state = {
    violations: [],
    blocks: 0,
    frames: new Map(),
    shots: new Set(),
    pendingSources: new Set(),
    writtenSources: new Set(),
  };

  await mkdir(join(config.out, "shots"), { recursive: true });
  await mkdir(join(config.out, "sources"), { recursive: true });

  for (const combo of combos) await auditCombo(browser, combo, state);

  await browser.close();

  state.violations.push(...tallBlocks(state.frames));

  const summary = summarize(state.violations);
  const text = summaryText(summary, state.blocks);

  await writeFile(join(config.out, "violations.json"), JSON.stringify(state.violations, null, 2));
  await writeFile(join(config.out, "summary.json"), JSON.stringify(summary, null, 2));
  await writeFile(join(config.out, "summary.txt"), text);

  process.stdout.write(`\n${text}\n\nWrote ${config.out}\n`);
};

await run();
