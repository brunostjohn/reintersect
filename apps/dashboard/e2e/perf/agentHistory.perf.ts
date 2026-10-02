import type { Page } from "@playwright/test";
import { LOADTEST_AGENT_URL, settleSurface, test } from "$e2e/fixtures/virtualLists";
import { startCdp } from "./agentPerfCdp.ts";
import {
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

const LOADTEST_CODING_TURNS_URL = "/agents/loadtestagentcodingturns";
const AGENT_SCROLLER = '[role="log"]';
const DISCLOSURE_TRIGGER = "button[aria-expanded][aria-controls]";
const LOADING_SELECTOR = '[data-skeleton], .skeleton, [aria-busy="true"]';
const HISTORY_TEST_TIMEOUT_MS = 300_000;
const FLING_NOTCHES = 40;
const FLING_NOTCH_PX = 700;
const FLING_NOTCH_GAP_MS = 16;
const FLING_PAUSE_MS = 1000;
const FLING_TAIL_MS = 500;
const REVEAL_NOTCH_PX = 400;
const REVEAL_SETTLE_MS = 350;
const REVEAL_MAX_NOTCHES = 80;
const HOVER_INTENT_MS = 250;
const EXPAND_OBSERVE_MS = 1000;
const CHAIN_TRIALS = 3;
const S3_BLANK_FRAMES_BUDGET = 0;
const S3_P95_FRAME_BUDGET_MS = 25;
const S4_CLICK_TO_ANIMATION_BUDGET_MS = 100;

const HISTORY_SURFACES = [
  { scenario: "history-fling-coding-turns", url: LOADTEST_CODING_TURNS_URL },
  { scenario: "history-fling-conversation", url: LOADTEST_AGENT_URL },
];

interface ChainTarget {
  identity: string;
  rowKey: string;
  triggerIndex: number;
}

interface ExpansionWatch {
  armed: boolean;
  clickAt: number | null;
  animationAt: number | null;
  animationName: string | null;
  loadingBeforeClick: boolean;
  loadingAppeared: boolean;
  observer: MutationObserver | null;
}

interface ExpansionWindow {
  __agentPerfExpand: ExpansionWatch;
}

const scrollerCenter = async (page: Page) => {
  const box = await page.locator(AGENT_SCROLLER).first().boundingBox();
  if (box === null) throw new Error("the agent scroller has no box");

  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
};

const scrollerGeometry = (page: Page) =>
  page.evaluate((selector) => {
    const scroller = document.querySelector(selector);
    return {
      scrollTop: Math.round(scroller?.scrollTop ?? 0),
      scrollHeight: scroller?.scrollHeight ?? 0,
    };
  }, AGENT_SCROLLER);

const fling = async (page: Page, deltaY: number) => {
  for (const _ of Array.from({ length: FLING_NOTCHES }).keys()) {
    await page.mouse.wheel(0, deltaY);
    await page.waitForTimeout(FLING_NOTCH_GAP_MS);
  }
};

const findCollapsedChain = (page: Page, used: readonly string[]) =>
  page.evaluate(
    ({ usedIdentities, scrollerSelector, triggerSelector }) => {
      const scroller = document.querySelector(scrollerSelector);
      if (scroller === null) return null;

      const bounds = scroller.getBoundingClientRect();
      const rows = [...scroller.querySelectorAll("[data-vrow-key]")].sort(
        (a, b) =>
          Number(b.getAttribute("data-vrow-index")) - Number(a.getAttribute("data-vrow-index")),
      );
      const candidates = rows.flatMap((row) => {
        const rowKey = row.getAttribute("data-vrow-key") ?? "";
        const triggers = [...row.querySelectorAll(triggerSelector)];
        const regions = triggers.map((trigger) =>
          document.getElementById(trigger.getAttribute("aria-controls") ?? ""),
        );
        const topLevel = triggers.filter(
          (trigger, index) =>
            !regions.some((region, other) => other !== index && region?.contains(trigger) === true),
        );
        return topLevel.map((trigger, ordinal) => ({
          trigger,
          rowKey,
          identity: `${rowKey}:${ordinal}`,
          triggerIndex: triggers.indexOf(trigger),
          besideRegion: regions[triggers.indexOf(trigger)]?.parentElement === trigger.parentElement,
        }));
      });
      const eligible = candidates.filter(({ trigger, identity }) => {
        if (usedIdentities.includes(identity)) return false;
        if (trigger.getAttribute("aria-expanded") !== "false") return false;

        const rect = trigger.getBoundingClientRect();
        if (rect.height === 0 || rect.top < bounds.top + 8) return false;
        if (rect.bottom > bounds.top + bounds.height * 0.7) return false;

        const hit = document.elementFromPoint(
          rect.left + rect.width / 2,
          rect.top + rect.height / 2,
        );
        return hit !== null && trigger.contains(hit);
      });
      const target = eligible.find(({ besideRegion }) => besideRegion) ?? eligible.at(0);

      return target === undefined
        ? null
        : { identity: target.identity, rowKey: target.rowKey, triggerIndex: target.triggerIndex };
    },
    { usedIdentities: used, scrollerSelector: AGENT_SCROLLER, triggerSelector: DISCLOSURE_TRIGGER },
  );

const revealCollapsedChain = async (page: Page, used: readonly string[]) => {
  const center = await scrollerCenter(page);

  for (const _ of Array.from({ length: REVEAL_MAX_NOTCHES }).keys()) {
    const target = await findCollapsedChain(page, used);
    if (target !== null) return target;

    await page.mouse.move(center.x, center.y);
    await page.mouse.wheel(0, -REVEAL_NOTCH_PX);
    await page.waitForTimeout(REVEAL_SETTLE_MS);
  }

  throw new Error(`no collapsed chain came into view within ${REVEAL_MAX_NOTCHES} wheel notches`);
};

const watchChainExpansion = (page: Page) =>
  page.evaluate(() => {
    const watch: ExpansionWatch = {
      armed: false,
      clickAt: null,
      animationAt: null,
      animationName: null,
      loadingBeforeClick: false,
      loadingAppeared: false,
      observer: null,
    };

    document.addEventListener(
      "click",
      (event) => {
        if (watch.armed && watch.clickAt === null) watch.clickAt = event.timeStamp;
      },
      true,
    );
    document.addEventListener(
      "animationstart",
      (event) => {
        if (!watch.armed || watch.clickAt === null || watch.animationAt !== null) return;
        if (!event.animationName.includes("collapsible-down")) return;

        watch.animationAt = event.timeStamp;
        watch.animationName = event.animationName;
      },
      true,
    );
    Object.assign(window, { __agentPerfExpand: watch });
  });

const armChainExpansion = (page: Page, rowKey: string) =>
  page.evaluate(
    ({ key, loadingSelector }) => {
      const watch = (window as unknown as ExpansionWindow).__agentPerfExpand;
      const row = [...document.querySelectorAll("[data-vrow-key]")].find(
        (element) => element.getAttribute("data-vrow-key") === key,
      );
      if (row === undefined) throw new Error(`row ${key} is not mounted`);

      watch.observer?.disconnect();
      watch.armed = true;
      watch.clickAt = null;
      watch.animationAt = null;
      watch.animationName = null;
      watch.loadingBeforeClick = row.querySelector(loadingSelector) !== null;
      watch.loadingAppeared = false;
      watch.observer = new MutationObserver(() => {
        if (row.querySelector(loadingSelector) !== null) watch.loadingAppeared = true;
      });
      watch.observer.observe(row, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ["aria-busy", "class", "data-skeleton"],
      });
    },
    { key: rowKey, loadingSelector: LOADING_SELECTOR },
  );

const readChainExpansion = (page: Page) =>
  page.evaluate(() => {
    const watch = (window as unknown as ExpansionWindow).__agentPerfExpand;
    watch.observer?.disconnect();
    watch.armed = false;

    return {
      clickAt: watch.clickAt,
      animationAt: watch.animationAt,
      animationName: watch.animationName,
      loadingBeforeClick: watch.loadingBeforeClick,
      loadingAppeared: watch.loadingAppeared,
    };
  });

const expandChain = async (page: Page, target: ChainTarget) => {
  const trigger = page
    .locator(AGENT_SCROLLER)
    .first()
    .locator(`[data-vrow-key=${JSON.stringify(target.rowKey)}]`)
    .locator(DISCLOSURE_TRIGGER)
    .nth(target.triggerIndex);

  await trigger.hover();
  await page.waitForTimeout(HOVER_INTENT_MS);
  await armChainExpansion(page, target.rowKey);
  await trigger.click();
  await page.waitForTimeout(EXPAND_OBSERVE_MS);

  return { identity: target.identity, ...(await readChainExpansion(page)) };
};

type ChainTrial = Awaited<ReturnType<typeof expandChain>>;

const median = (values: readonly number[]) => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted.at(Math.floor(sorted.length / 2)) ?? null;
};

test.describe.configure({ mode: "default", retries: 0 });

for (const { scenario, url } of HISTORY_SURFACES) {
  test(`S3 history-fling ${url} @agent-perf`, async ({ virtualPage }, testInfo) => {
    test.setTimeout(HISTORY_TEST_TIMEOUT_MS);

    await installAgentPerfProbe(virtualPage);
    const cdp = await startCdp(virtualPage);
    await virtualPage.goto(url, { waitUntil: "load" });
    await settleSurface(virtualPage);

    const center = await scrollerCenter(virtualPage);
    await virtualPage.mouse.move(center.x, center.y);
    const geometryBefore = await scrollerGeometry(virtualPage);
    const metricsBefore = await cdp.readMetrics();
    cdp.resetSockets();
    const stopTrace = await cdp.startTrace({ testInfo, scenario });
    await startAgentPerf(virtualPage);

    await fling(virtualPage, -FLING_NOTCH_PX);
    await virtualPage.waitForTimeout(FLING_PAUSE_MS);
    const geometryAfterUp = await scrollerGeometry(virtualPage);
    await fling(virtualPage, FLING_NOTCH_PX);
    await virtualPage.waitForTimeout(FLING_TAIL_MS);

    await stopAgentPerf(virtualPage);
    const metricsAfter = await cdp.readMetrics();
    const websocket = cdp.readSockets();
    await stopTrace();

    const summary = {
      url,
      geometry: {
        before: geometryBefore,
        afterUp: geometryAfterUp,
        afterDown: await scrollerGeometry(virtualPage),
      },
      ...summarize(await readAgentPerf(virtualPage)),
      cdp: metricsDelta(metricsBefore, metricsAfter),
      websocket,
    };
    await attachSummary({ testInfo, scenario, summary });

    expectWithinBudget({
      label: `${scenario} blank frames`,
      value: summary.blankFrames,
      budget: S3_BLANK_FRAMES_BUDGET,
    });
    expectWithinBudget({
      label: `${scenario} p95 frame ms`,
      value: summary.frames.p95,
      budget: S3_P95_FRAME_BUDGET_MS,
    });
  });
}

test(`S4 chain-expand ${LOADTEST_CODING_TURNS_URL} @agent-perf`, async ({
  virtualPage,
}, testInfo) => {
  test.setTimeout(HISTORY_TEST_TIMEOUT_MS);

  await installAgentPerfProbe(virtualPage);
  const cdp = await startCdp(virtualPage);
  await virtualPage.goto(LOADTEST_CODING_TURNS_URL, { waitUntil: "load" });
  await settleSurface(virtualPage);
  await watchChainExpansion(virtualPage);

  const stopTrace = await cdp.startTrace({ testInfo, scenario: "chain-expand" });
  const trials: ChainTrial[] = [];
  for (const _ of Array.from({ length: CHAIN_TRIALS }).keys()) {
    const target = await revealCollapsedChain(
      virtualPage,
      trials.map(({ identity }) => identity),
    );
    trials.push(await expandChain(virtualPage, target));
  }
  await stopTrace();

  const raw = await readAgentPerf(virtualPage);
  const measured = trials.map(({ clickAt, animationAt, ...trial }) => ({
    ...trial,
    clickToAnimationMs:
      clickAt === null || animationAt === null ? null : Math.round(animationAt - clickAt),
    loafAfterClick: summarizeLoaf(
      clickAt === null
        ? []
        : entriesWithin(raw.loaf, { from: clickAt, to: clickAt + EXPAND_OBSERVE_MS }),
    ),
  }));
  const medianClickToAnimationMs = median(
    measured.flatMap(({ clickToAnimationMs }) =>
      clickToAnimationMs === null ? [] : [clickToAnimationMs],
    ),
  );

  await attachSummary({
    testInfo,
    scenario: "chain-expand",
    summary: {
      url: LOADTEST_CODING_TURNS_URL,
      hoverMs: HOVER_INTENT_MS,
      observeMs: EXPAND_OBSERVE_MS,
      medianClickToAnimationMs,
      trials: measured,
    },
  });

  expectWithinBudget({
    label: "S4 median click to collapsible-down ms",
    value: medianClickToAnimationMs ?? Number.POSITIVE_INFINITY,
    budget: S4_CLICK_TO_ANIMATION_BUDGET_MS,
  });
});
