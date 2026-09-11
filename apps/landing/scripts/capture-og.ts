/// <reference types="node" />
import { readFileSync, statSync } from "node:fs";
import { parseArgs } from "node:util";
import { chromium } from "@playwright/test";

const OG_WIDTH = 1200;
const OG_HEIGHT = 630;
const OG_MAX_BYTES = 4_000_000;
const READY_TIMEOUT_MS = 20_000;
const BLOCKED_HOSTS = /n\.reintersect\.com|fonts\.googleapis\.com|fonts\.gstatic\.com/;
const DEFAULT_OUTPUT = new URL("../static/homepage-og.png", import.meta.url).pathname;

const { values } = parseArgs({
  options: {
    scale: { type: "string", default: "2" },
    standin: { type: "boolean", default: false },
    out: { type: "string", default: DEFAULT_OUTPUT },
  },
});

const port = process.env.STACK_LANDING_PORT;
if (!port) {
  throw new Error(
    "STACK_LANDING_PORT is unset: run through `pnpm stack exec --` with the landing profile started",
  );
}

const origin = `http://127.0.0.1:${port}`;
const outputPath = values.out ?? DEFAULT_OUTPUT;

const relaxPerformanceCaveat = () => {
  const original = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function relaxedGetContext(
    this: HTMLCanvasElement,
    type: string,
    attributes?: unknown,
  ) {
    const relaxed =
      type === "webgl2" && attributes && typeof attributes === "object"
        ? { ...attributes, failIfMajorPerformanceCaveat: false }
        : attributes;
    return Reflect.apply(original, this, [type, relaxed]);
  } as typeof original;
};

const browser = await chromium.launch({
  headless: true,
  args: ["--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"],
});

try {
  const context = await browser.newContext({
    viewport: { width: OG_WIDTH, height: OG_HEIGHT },
    deviceScaleFactor: Number(values.scale),
    reducedMotion: "reduce",
    colorScheme: "dark",
  });
  await context.route(BLOCKED_HOSTS, (route) => route.abort());
  if (!values.standin) await context.addInitScript(relaxPerformanceCaveat);

  const page = await context.newPage();
  const pageErrors: string[] = [];
  page.on("pageerror", (pageError) => pageErrors.push(String(pageError)));

  const response = await page.goto(`${origin}/__og`, { waitUntil: "networkidle" });
  if (response?.status() !== 200) {
    throw new Error(`GET /__og returned ${response?.status()}; is the landing profile running?`);
  }

  await page.waitForFunction(
    () =>
      document.fonts.status === "loaded" &&
      document.querySelector(".og-card .dither-field")?.matches(".dither-ready, .dither-fallback"),
    null,
    { timeout: READY_TIMEOUT_MS },
  );

  const state = await page.evaluate(async () => {
    await Promise.all(Array.from(document.images, (image) => image.decode()));
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const card = document.querySelector(".og-card")?.getBoundingClientRect();
    return {
      ready:
        document.querySelector(".og-card .dither-field")?.classList.contains("dither-ready") ??
        false,
      card: card ? [card.x, card.y, card.width, card.height] : null,
      wordmarks: document.querySelectorAll("#mask0_26036_451").length,
    };
  });

  if (pageErrors.length > 0) throw new Error(`Page errors: ${pageErrors.join("; ")}`);
  if (!(state.ready || values.standin)) {
    throw new Error("Dither field fell back to the CSS stand-in; pass --standin to accept it");
  }
  if (state.wordmarks !== 1) throw new Error(`Expected one wordmark, found ${state.wordmarks}`);
  if (JSON.stringify(state.card) !== JSON.stringify([0, 0, OG_WIDTH, OG_HEIGHT])) {
    throw new Error(
      `Stage is ${JSON.stringify(state.card)}, expected 0,0,${OG_WIDTH},${OG_HEIGHT}`,
    );
  }

  await page.screenshot({
    path: outputPath,
    type: "png",
    clip: { x: 0, y: 0, width: OG_WIDTH, height: OG_HEIGHT },
    animations: "disabled",
    caret: "hide",
  });
} finally {
  await browser.close();
}

const png = readFileSync(outputPath);
const bytes = statSync(outputPath).size;
const mode = values.standin ? "standin" : "shader";
console.log(
  `${outputPath}: ${png.readUInt32BE(16)}x${png.readUInt32BE(20)}, ${bytes} bytes, ${mode}`,
);
if (bytes > OG_MAX_BYTES) {
  throw new Error(`PNG exceeds ${OG_MAX_BYTES} bytes; rerun with --scale 1`);
}
