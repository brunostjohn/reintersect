import type { Page } from "@playwright/test";
import type { AgentPerfSnapshot } from "./types.ts";
import { expect } from "@playwright/test";
import {
  AGENT_CONVERSATION_URL_PATTERN,
  agentComposerInput,
  agentTest,
  openAgentComposer,
  pickAgentModel,
  sendMessageButton,
  stopGeneratingButton,
  submitAgentComposer,
} from "$e2e/authenticated/agents/helpers";
import { shortId } from "$e2e/fixtures";
import { startCdp } from "./agentPerfCdp.ts";
import {
  armAgentPerfAutostart,
  installAgentPerfProbe,
  readAgentPerf,
  startAgentPerf,
  stopAgentPerf,
} from "./agentPerfProbe.ts";
import {
  attachSummary,
  entriesWithin,
  expectWithinBudget,
  metricsDelta,
  summarize,
  summarizeLoaf,
} from "./agentPerfSummary.ts";

const test = agentTest;

const LONG_CODING_TURN_MODEL = "Fixture: Long coding turn";
const STREAM_TEST_TIMEOUT_MS = 360_000;
const STREAM_START_TIMEOUT_MS = 60_000;
const TURN_SETTLE_TIMEOUT_MS = 180_000;
const CHAIN_COLLAPSE_SETTLE_MS = 300;
const RELOAD_AT_SHARE_OF_S1_STREAM = 0.45;
const FALLBACK_RELOAD_AFTER_LOG_TEXT_CHARS = 1500;
const S1_P95_FRAME_BUDGET_MS = 33;
const S1_MAX_FRAME_BUDGET_MS = 100;

interface StreamTiming {
  s1StreamMs?: number;
}

const streamTiming: StreamTiming = {};

const logTextLength = (page: Page) =>
  page.evaluate(
    () =>
      [...document.querySelectorAll('[role="log"]')].find(
        (element) => element.closest("[data-vrow-index]") === null,
      )?.textContent?.length ?? 0,
  );

const typeLongCodingPrompt = async (page: Page) => {
  await openAgentComposer(page);
  await pickAgentModel(page, LONG_CODING_TURN_MODEL);

  const input = agentComposerInput(page);
  const prompt = `Perf coding turn ${shortId()}`;
  await input.click();
  await input.pressSequentially(prompt);
  await expect(input).toContainText(prompt);
};

const submitLongCodingTurn = async (page: Page) => {
  await submitAgentComposer(page);
  await expect(page).toHaveURL(AGENT_CONVERSATION_URL_PATTERN, {
    timeout: STREAM_START_TIMEOUT_MS,
  });
  await expect(stopGeneratingButton(page)).toBeVisible({ timeout: STREAM_START_TIMEOUT_MS });
};

const waitForTurnSettled = async (page: Page) => {
  await expect(stopGeneratingButton(page)).toBeHidden({ timeout: TURN_SETTLE_TIMEOUT_MS });
  await expect(sendMessageButton(page)).toBeVisible();
};

const measureRowGeometry = (page: Page) =>
  page.evaluate(() => {
    const round = (value: number) => Math.round(value * 10) / 10;
    const scroller = [...document.querySelectorAll('[role="log"]')].find(
      (element) => element.closest("[data-vrow-index]") === null,
    );
    const rows = [...(scroller?.querySelectorAll("[data-vrow-index]") ?? [])]
      .map((row) => ({
        index: Number(row.getAttribute("data-vrow-index")),
        key: row.getAttribute("data-vrow-key") ?? "",
        rect: row.getBoundingClientRect(),
        contentHeight: row.firstElementChild?.scrollHeight ?? 0,
      }))
      .sort((a, b) => a.index - b.index);
    const heights = rows.map(({ index, key, rect, contentHeight }) => ({
      index,
      key,
      rowHeight: round(rect.height),
      contentHeight,
      mismatch: round(Math.abs(rect.height - contentHeight)),
    }));
    const gaps = rows.slice(1).flatMap((row, position) => {
      const previous = rows[position];
      return previous.index + 1 === row.index ? [round(row.rect.top - previous.rect.bottom)] : [];
    });
    const [worstHeightMismatch] = [...heights].sort((a, b) => b.mismatch - a.mismatch);

    return {
      rows: rows.length,
      maxHeightMismatchPx: Math.max(0, ...heights.map(({ mismatch }) => mismatch)),
      heightMismatchesOver1px: heights.filter(({ mismatch }) => mismatch > 1).length,
      worstHeightMismatch: worstHeightMismatch ?? null,
      maxGapPx: Math.max(0, ...gaps),
      gapsOver1px: gaps.filter((gap) => gap > 1).length,
      maxOverlapPx: Math.max(0, ...gaps.map((gap) => -gap)),
      overlapsOver1px: gaps.filter((gap) => gap < -1).length,
    };
  });

const waitForHalfStream = async (page: Page, sentAt: number) => {
  if (streamTiming.s1StreamMs !== undefined) {
    const reloadAfterMs = streamTiming.s1StreamMs * RELOAD_AT_SHARE_OF_S1_STREAM;
    await page.waitForTimeout(Math.max(0, reloadAfterMs - (performance.now() - sentAt)));
    return `elapsed >= ${RELOAD_AT_SHARE_OF_S1_STREAM} of the S1 stream (${Math.round(reloadAfterMs)}ms)`;
  }

  await expect
    .poll(() => logTextLength(page), { timeout: TURN_SETTLE_TIMEOUT_MS })
    .toBeGreaterThanOrEqual(FALLBACK_RELOAD_AFTER_LOG_TEXT_CHARS);
  return `log text >= ${FALLBACK_RELOAD_AFTER_LOG_TEXT_CHARS} chars (no S1 duration in this worker)`;
};

const summarizeResumeText = (
  samples: AgentPerfSnapshot["textSamples"],
  preReloadTextLength: number,
) => {
  const firstTextIndex = samples.findIndex(({ length }) => length > 0);
  const visible = firstTextIndex === -1 ? [] : samples.slice(firstTextIndex);
  const drops = visible
    .slice(1)
    .map((sample, index) => visible[index].length - sample.length)
    .filter((drop) => drop > 0);
  const resumed = samples.find(({ length }) => length > preReloadTextLength);

  return {
    firstTextSinceReloadMs: visible.length === 0 ? null : Math.round(visible[0].t),
    resumeSinceReloadMs: resumed === undefined ? null : Math.round(resumed.t),
    textLengthDecreases: drops.length,
    maxTextLengthDropChars: Math.max(0, ...drops),
  };
};

test.describe.configure({ mode: "default", retries: 0 });

test("S1 live-stream and S5 chain-collapse @agent-perf", async ({ adminPage }, testInfo) => {
  test.setTimeout(STREAM_TEST_TIMEOUT_MS);

  await installAgentPerfProbe(adminPage);
  const cdp = await startCdp(adminPage);
  await typeLongCodingPrompt(adminPage);

  const metricsBefore = await cdp.readMetrics();
  cdp.resetSockets();
  const stopTrace = await cdp.startTrace({ testInfo, scenario: "live-stream" });
  await startAgentPerf(adminPage);
  const sentAt = performance.now();

  await submitLongCodingTurn(adminPage);
  await waitForTurnSettled(adminPage);

  const streamMs = performance.now() - sentAt;
  await stopAgentPerf(adminPage);
  const metricsAfter = await cdp.readMetrics();
  const websocket = cdp.readSockets();
  streamTiming.s1StreamMs = streamMs;

  await adminPage.waitForTimeout(CHAIN_COLLAPSE_SETTLE_MS);
  const rowGeometry = await measureRowGeometry(adminPage);
  await stopTrace();

  const summary = {
    streamMs: Math.round(streamMs),
    ...summarize(await readAgentPerf(adminPage)),
    cdp: metricsDelta(metricsBefore, metricsAfter),
    websocket,
  };
  await attachSummary({ testInfo, scenario: "live-stream", summary });
  await attachSummary({
    testInfo,
    scenario: "chain-collapse",
    summary: { settleWaitMs: CHAIN_COLLAPSE_SETTLE_MS, ...rowGeometry },
  });

  expectWithinBudget({
    label: "S1 p95 frame ms",
    value: summary.frames.p95,
    budget: S1_P95_FRAME_BUDGET_MS,
  });
  expectWithinBudget({
    label: "S1 max frame ms",
    value: summary.frames.max,
    budget: S1_MAX_FRAME_BUDGET_MS,
  });
});

test("S2 resume @agent-perf", async ({ adminPage }, testInfo) => {
  test.setTimeout(STREAM_TEST_TIMEOUT_MS);

  await installAgentPerfProbe(adminPage);
  const cdp = await startCdp(adminPage);
  await typeLongCodingPrompt(adminPage);

  const sentAt = performance.now();
  await submitLongCodingTurn(adminPage);
  const reloadRule = await waitForHalfStream(adminPage, sentAt);

  await expect(
    stopGeneratingButton(adminPage),
    "the turn must still stream at reload",
  ).toBeVisible();
  const preReloadTextLength = await logTextLength(adminPage);
  const reloadAtMs = Math.round(performance.now() - sentAt);

  await armAgentPerfAutostart(adminPage, { trackText: true });
  cdp.resetSockets();
  const stopTrace = await cdp.startTrace({ testInfo, scenario: "resume" });
  await adminPage.reload({ waitUntil: "commit" });

  await expect(stopGeneratingButton(adminPage)).toBeVisible({ timeout: STREAM_START_TIMEOUT_MS });
  await waitForTurnSettled(adminPage);
  await stopAgentPerf(adminPage);
  const websocket = cdp.readSockets();
  await stopTrace();

  const raw = await readAgentPerf(adminPage);
  const resume = summarizeResumeText(raw.textSamples, preReloadTextLength);
  const resumeWindow = { from: 0, to: resume.resumeSinceReloadMs ?? raw.stoppedAt };

  await attachSummary({
    testInfo,
    scenario: "resume",
    summary: {
      reloadRule,
      reloadAtMs,
      preReloadTextLength,
      resumeRule: "first frame whose log text exceeds preReloadTextLength",
      ...resume,
      loafUntilResume: summarizeLoaf(entriesWithin(raw.loaf, resumeWindow)),
      ...summarize(raw),
      websocket,
    },
  });
});
