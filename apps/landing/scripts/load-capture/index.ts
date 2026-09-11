import type { Browser } from "@playwright/test";
import type { CaptureOptions, RecorderConfig } from "./types.ts";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { createCapturePage, launchCaptureBrowser, readDocumentFacts } from "./browser.ts";
import { analyseFrames, regionBands, summariseFrames } from "./images.ts";
import { runDirectoryName } from "./options.ts";
import {
  DITHER_RESOLVED_SELECTOR,
  DITHER_SELECTOR,
  FONT_FAMILY,
  PROBE_STYLE_PROPERTIES,
  PROBES,
  REMOTE_SELECTOR,
  SECTIONS,
} from "./probes.ts";
import { writeRunIndex } from "./report.ts";
import { createScreencast } from "./screencast.ts";
import { scrollToSectionTop, walkSections } from "./sections.ts";
import { waitForSettled } from "./settle.ts";
import { buildSummary, firstContentfulPaintMs } from "./summary.ts";

export { CAPTURE_ARGS, resolveOptions } from "./options.ts";

const FONT_DEADLINE_MS = 30_000;

const FONT_WIDTH_EPSILON = 0.05;

const RECORDER_CONFIG: RecorderConfig = {
  probes: PROBES,
  family: FONT_FAMILY,
  ditherSelector: DITHER_SELECTOR,
  ditherResolvedSelector: DITHER_RESOLVED_SELECTOR,
  remoteSelector: REMOTE_SELECTOR,
  fontDeadlineMs: FONT_DEADLINE_MS,
  fontWidthEpsilon: FONT_WIDTH_EPSILON,
  styleProperties: PROBE_STYLE_PROPERTIES,
};

const commandFor = (options: CaptureOptions) =>
  [
    "node apps/landing/scripts/capture-load.ts",
    `--origin ${options.origin}`,
    `--label ${options.label}`,
    `--viewport ${options.viewport}`,
    `--cache ${options.cache}`,
    `--at ${options.at}`,
    `--throttle ${options.throttle}`,
    `--cpu ${options.cpu}`,
    options.scroll ? "--scroll" : "",
    `--settle-ms ${options.settleMs}`,
    `--quiet-ms ${options.quietMs}`,
    `--out ${options.out}`,
  ]
    .filter((part) => part.length > 0)
    .join(" ");

const writeJson = (path: string, value: unknown) =>
  writeFile(path, `${JSON.stringify(value, null, 2)}\n`);

export interface RunOnceOptions {
  browser: Browser;
  options: CaptureOptions;
  repeatIndex: number;
}

const runOnce = async ({ browser, options, repeatIndex }: RunOnceOptions) => {
  const startedAt = new Date();
  const runDir = join(options.out, runDirectoryName({ options, repeatIndex, startedAt }));
  const framesDir = join(runDir, "frames");
  const sheetsDir = join(runDir, "sheets");
  const sectionsDir = join(runDir, "sections");
  for (const directory of [framesDir, sheetsDir, sectionsDir]) {
    await mkdir(directory, { recursive: true });
  }

  const keepsFrames = repeatIndex === 0;
  const { context, page, client, diagnostics, viewport } = await createCapturePage({
    browser,
    options,
    recorder: RECORDER_CONFIG,
  });
  const screencast = createScreencast({
    client,
    framesDir,
    width: viewport.width,
    height: viewport.height,
  });
  const url = `${options.origin}/`;
  const settle = { page, quietMs: options.quietMs, settleMs: options.settleMs };

  screencast.collect(false);
  await screencast.start();
  if (options.cache === "warm") {
    await page.goto(url, { waitUntil: "commit" });
    await waitForSettled(settle);
    const section = SECTIONS.find((candidate) => candidate.id === options.at);
    if (section) {
      await scrollToSectionTop({ page, selector: section.selector });
      await waitForSettled(settle);
    }
    await screencast.stop();
    screencast.collect(keepsFrames);
    await screencast.start();
  } else {
    screencast.collect(keepsFrames);
  }

  const response =
    options.cache === "warm"
      ? await page.reload({ waitUntil: "commit" })
      : await page.goto(url, { waitUntil: "commit" });
  if (response && response.status() >= 400) {
    throw new Error(`${url} returned ${response.status()}; is the origin serving the landing?`);
  }

  const timeOrigin = await page.evaluate(() => performance.timeOrigin);
  const settleTimedOut = await waitForSettled(settle);
  await page.evaluate(() => window.__loadCapture.snapshot("settle"));
  const settledFrameIndex = screencast.lastIndex();
  const sectionCaptures = options.scroll
    ? await walkSections({ page, sectionsDir, quietMs: options.quietMs })
    : null;

  await screencast.stop();
  const frames = keepsFrames ? await screencast.finalize(timeOrigin) : [];
  const facts = await readDocumentFacts(page, FONT_FAMILY);
  const state = await page.evaluate(() => window.__loadCapture.drain());
  await context.close();

  const loadFrames = frames.filter((frame) => frame.index <= settledFrameIndex);
  const regions = regionBands({
    snapshots: state.snapshots.settle ?? [],
    viewportHeight: viewport.height,
    rows: viewport.gridRows,
    textProbeIds: PROBES.filter((probe) => probe.font).map((probe) => probe.id),
  });
  const analysis =
    loadFrames.length > 0
      ? await analyseFrames({
          browser,
          framesDir,
          sheetsDir,
          frames: loadFrames,
          columns: viewport.gridColumns,
          rows: viewport.gridRows,
          regions,
        })
      : { stats: [], sheets: [] };

  const summary = buildSummary({
    options,
    repeatIndex,
    startedAt: startedAt.toISOString(),
    browserVersion: browser.version(),
    state,
    facts,
    frames,
    frameSummary: summariseFrames({
      frames: loadFrames,
      stats: analysis.stats,
      regions,
      fcpMs: firstContentfulPaintMs(state.events),
      fontApplied: state.fontApplied,
    }),
    sectionCaptures,
    settleTimedOut,
  });
  const command = commandFor(options);

  await writeJson(join(runDir, "run.json"), {
    options,
    repeatIndex,
    url,
    command,
    status: response?.status() ?? null,
    browserVersion: browser.version(),
    viewport,
    startedAt: startedAt.toISOString(),
    finishedAt: new Date().toISOString(),
    settledFrameIndex,
    frameCount: frames.length,
    pageErrors: diagnostics.pageErrors,
    consoleErrors: diagnostics.consoleErrors,
    hydrationWarnings: diagnostics.hydrationWarnings,
    screencastAckErrors: screencast.ackErrors,
    assetHashes: facts.assetHashes,
    preloadedFontUrls: facts.preloadedFontUrls,
    fontFaceRules: facts.fontFaceRules,
    regions,
  });
  await writeJson(join(runDir, "timeline.json"), {
    timeOrigin,
    mutations: state.mutations,
    fontApplied: state.fontApplied,
    snapshots: state.snapshots,
    events: state.events,
  });
  await writeJson(join(runDir, "summary.json"), summary);
  await writeJson(join(runDir, "frames", "stats.json"), analysis.stats);
  await writeRunIndex({ runDir, summary, frames: loadFrames, sheets: analysis.sheets, command });

  return { runDir, summary };
};

export const runCapture = async (options: CaptureOptions) => {
  const browser = await launchCaptureBrowser();
  try {
    const runs = [];
    for (const repeatIndex of Array.from({ length: options.repeat }, (_, index) => index)) {
      const run = await runOnce({ browser, options, repeatIndex });
      console.log(
        `${run.runDir}: cls ${run.summary.cls.total}, fcp ${run.summary.timings.fcpMs}, frames ${run.summary.frames.total}`,
      );
      runs.push(run);
    }
    return runs;
  } finally {
    await browser.close();
  }
};
