/// <reference types="node" />
import type { BrowserContext } from "@playwright/test";
import { readFileSync, statSync } from "node:fs";
import { parseArgs } from "node:util";
import { chromium } from "@playwright/test";

const OG_WIDTH = 1200;
const OG_HEIGHT = 630;
const OG_MAX_BYTES = 4_000_000;
const READY_TIMEOUT_MS = 20_000;
const BLOCKED_HOSTS = /n\.reintersect\.com|fonts\.googleapis\.com|fonts\.gstatic\.com/;

const CARD_OUTPUTS = {
  home: "../static/homepage-og.png",
  about: "../static/og/about.png",
  "compare-slack": "../static/og/compare-slack.png",
  integrations: "../static/og/integrations.png",
  desktop: "../static/og/desktop.png",
} as const;

type CardId = keyof typeof CARD_OUTPUTS;

const CARD_IDS = Object.keys(CARD_OUTPUTS) as CardId[];

const isCardId = (value: string): value is CardId => CARD_IDS.some((id) => id === value);

const { values } = parseArgs({
  options: {
    card: { type: "string", default: "home" },
    scale: { type: "string", default: "2" },
    out: { type: "string" },
  },
});

const requested = values.card ?? "home";
if (requested !== "all" && !isCardId(requested)) {
  throw new Error(`Unknown card "${requested}"; use one of ${CARD_IDS.join(", ")}, or all`);
}

const cards = requested === "all" ? CARD_IDS : CARD_IDS.filter((id) => id === requested);
if (values.out && cards.length > 1) throw new Error("--out needs a single --card");

const port = process.env.STACK_LANDING_PORT;
if (!port) {
  throw new Error(
    "STACK_LANDING_PORT is unset: run through `pnpm stack exec --` with the landing profile started",
  );
}

const origin = `http://127.0.0.1:${port}`;

const outputFor = (card: CardId) =>
  values.out ?? new URL(CARD_OUTPUTS[card], import.meta.url).pathname;

const captureCard = async (context: BrowserContext, card: CardId) => {
  const outputPath = outputFor(card);
  const page = await context.newPage();
  const pageErrors: string[] = [];
  page.on("pageerror", (pageError) => pageErrors.push(String(pageError)));

  const response = await page.goto(`${origin}/__og?card=${card}`, { waitUntil: "networkidle" });
  if (response?.status() !== 200) {
    throw new Error(
      `GET /__og?card=${card} returned ${response?.status()}; is the landing profile running?`,
    );
  }

  await page.waitForFunction(
    () =>
      document.fonts.status === "loaded" &&
      Array.from(document.querySelectorAll(".og-card .dither-field")).every((field) =>
        field.matches(".dither-fallback"),
      ) &&
      Array.from(document.querySelectorAll(".og-card .dither-image")).every((image) =>
        image.matches(".dither-ready, .dither-fallback"),
      ),
    null,
    { timeout: READY_TIMEOUT_MS },
  );

  const state = await page.evaluate(async () => {
    await Promise.all(Array.from(document.images, (image) => image.decode()));
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const stage = document.querySelector(".og-card")?.getBoundingClientRect();
    return {
      stage: stage ? [stage.x, stage.y, stage.width, stage.height] : null,
      wordmarks: document.querySelectorAll("#mask0_26036_451").length,
    };
  });

  if (pageErrors.length > 0) throw new Error(`${card}: page errors: ${pageErrors.join("; ")}`);
  if (state.wordmarks !== 1) {
    throw new Error(`${card}: expected one wordmark, found ${state.wordmarks}`);
  }
  if (JSON.stringify(state.stage) !== JSON.stringify([0, 0, OG_WIDTH, OG_HEIGHT])) {
    throw new Error(
      `${card}: stage is ${JSON.stringify(state.stage)}, expected 0,0,${OG_WIDTH},${OG_HEIGHT}`,
    );
  }

  await page.screenshot({
    path: outputPath,
    type: "png",
    clip: { x: 0, y: 0, width: OG_WIDTH, height: OG_HEIGHT },
    animations: "disabled",
    caret: "hide",
  });
  await page.close();

  const png = readFileSync(outputPath);
  const bytes = statSync(outputPath).size;
  console.log(`${outputPath}: ${png.readUInt32BE(16)}x${png.readUInt32BE(20)}, ${bytes} bytes`);
  if (bytes > OG_MAX_BYTES) {
    throw new Error(`${card}: PNG exceeds ${OG_MAX_BYTES} bytes; rerun with --scale 1`);
  }
};

const browser = await chromium.launch({ headless: true });

try {
  const context = await browser.newContext({
    viewport: { width: OG_WIDTH, height: OG_HEIGHT },
    deviceScaleFactor: Number(values.scale),
    reducedMotion: "reduce",
    colorScheme: "dark",
  });
  await context.route(BLOCKED_HOSTS, (route) => route.abort());

  for (const card of cards) {
    await captureCard(context, card);
  }
} finally {
  await browser.close();
}
