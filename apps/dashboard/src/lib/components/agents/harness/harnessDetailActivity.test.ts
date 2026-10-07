import type { CodingToolState } from "$lib/components/agents/parts/codingActivity";
import type { HarnessDetailStep, HarnessStep, HarnessStepPart } from "./types";
import { describe, expect, it } from "vitest";
import { getDetailStepSections } from "./harnessDetailActivity";
import { getHarnessStepActivity, getStepErrorText } from "./harnessStepActivity";

interface StepOptions {
  readonly state?: CodingToolState;
  readonly stopped?: boolean;
}

const stepPart = (step: HarnessStep, { state = "output-available", stopped }: StepOptions = {}) =>
  ({
    type: "harness-step",
    toolCallId: "toolu_1",
    toolName: "WebFetch",
    state,
    step,
    ...(stopped === undefined ? {} : { stopped }),
  }) satisfies HarnessStepPart;

const STOPPED: StepOptions = { state: "output-error", stopped: true };

const activityOf = (step: HarnessStep, options?: StepOptions) =>
  getHarnessStepActivity(stepPart(step, options));

const labelOf = (step: HarnessStep, options?: StepOptions) => activityOf(step, options).label;

const WEB_PAGE: HarnessDetailStep = {
  kind: "webPage",
  url: "https://svelte.dev/docs/svelte/$effect/",
  prompt: "When does it re-run?",
  summary: "When state it read changes.",
};

describe("web page steps", () => {
  it("reads like the page read our own agent does", () => {
    expect(labelOf(WEB_PAGE, { state: "input-available" })).toBe(
      "Reading svelte.dev/docs/svelte/$effect…",
    );
    expect(labelOf(WEB_PAGE)).toBe("Read svelte.dev/docs/svelte/$effect.");
    expect(activityOf(WEB_PAGE).icon.type).toBe("globe");
    expect(labelOf(WEB_PAGE, { state: "output-error" })).toBe("Couldn't read the page.");
    expect(labelOf(WEB_PAGE, STOPPED)).toBe("Stopped reading svelte.dev/docs/svelte/$effect.");
  });

  it("drops the trailing slash of a site root and survives a missing URL", () => {
    expect(labelOf({ kind: "webPage", url: "https://svelte.dev/" })).toBe("Read svelte.dev.");
    expect(labelOf({ kind: "webPage" })).toBe("Read a page.");
    expect(labelOf({ kind: "webPage" }, { state: "input-streaming" })).toBe("Reading a page…");
    expect(labelOf({ kind: "webPage" }, STOPPED)).toBe("Stopped reading the page.");
  });

  it("opens onto the prompt and the summary", () => {
    expect(getDetailStepSections(WEB_PAGE)).toStrictEqual([
      { label: "Prompt", content: "When does it re-run?" },
      { label: "Summary", content: "When state it read changes." },
    ]);
    expect(getDetailStepSections({ kind: "webPage", url: "https://svelte.dev" })).toStrictEqual([]);
  });
});

describe("plan, skill and monitor steps", () => {
  it("proposes a plan and opens onto it", () => {
    const plan: HarnessDetailStep = { kind: "plan", plan: "1. Read.\n2. Write." };

    expect(labelOf(plan, { state: "input-streaming" })).toBe("Writing up a plan…");
    expect(labelOf(plan)).toBe("Proposed a plan.");
    expect(labelOf(plan, { state: "output-error" })).toBe("Couldn't propose the plan.");
    expect(labelOf(plan, STOPPED)).toBe("Stopped writing up the plan.");
    expect(activityOf(plan).icon.type).toBe("plan");
    expect(getDetailStepSections(plan)).toStrictEqual([
      { label: "Plan", content: "1. Read.\n2. Write." },
    ]);
  });

  it("names the skill as a subject", () => {
    const skill: HarnessDetailStep = { kind: "skill", skill: "frontend-design" };

    expect(activityOf(skill).labelParts).toStrictEqual([
      { text: "Used the ", kind: "text" },
      { text: "frontend-design", kind: "subject" },
      { text: " skill.", kind: "text" },
    ]);
    expect(labelOf(skill, { state: "input-available" })).toBe("Using the frontend-design skill…");
    expect(labelOf(skill, { state: "output-error" })).toBe(
      "Couldn't use the frontend-design skill.",
    );
    expect(labelOf({ kind: "skill" })).toBe("Used a skill.");
    expect(getDetailStepSections(skill)).toStrictEqual([]);
  });

  it("watches a command, a socket or a described stream", () => {
    expect(labelOf({ kind: "monitor", command: "tail -f dev.log" })).toBe(
      "Started watching tail -f dev.log.",
    );
    expect(labelOf({ kind: "monitor", url: "wss://example.test/feed" })).toBe(
      "Started watching wss://example.test/feed.",
    );
    expect(activityOf({ kind: "monitor", url: "wss://example.test/feed" }).icon.type).toBe("eye");
    expect(activityOf({ kind: "monitor", command: "tail -f dev.log" }).icon.type).toBe("eye");
    expect(labelOf({ kind: "monitor", description: "deploy errors" }, STOPPED)).toBe(
      "Stopped watching deploy errors.",
    );
    expect(labelOf({ kind: "monitor" }, { state: "input-available" })).toBe("Starting a monitor…");
    expect(
      getDetailStepSections({ kind: "monitor", command: "tail -f dev.log", description: "errors" }),
    ).toStrictEqual([{ content: "errors" }]);
  });
});

describe("stopped steps", () => {
  it("says stopped for every kind of step and shows no error", () => {
    const part = stepPart({ kind: "tool", name: "LSP", input: {}, output: undefined }, STOPPED);

    expect(getHarnessStepActivity(part)).toMatchObject({
      icon: { type: "ban" },
      label: "Stopped using LSP.",
    });
    expect(getStepErrorText({ ...part, errorText: "aborted" })).toBe("");
    expect(labelOf({ kind: "webSearch", query: "runes", sources: [] }, STOPPED)).toBe(
      "Stopped searching the web.",
    );
    expect(labelOf({ kind: "subagent", description: "Map rows", background: false }, STOPPED)).toBe(
      "Stopped a subagent to map rows.",
    );
    expect(labelOf({ kind: "subagent", background: false }, STOPPED)).toBe("Stopped a subagent.");
    expect(labelOf({ kind: "backgroundCommand", command: "pnpm dev" }, STOPPED)).toBe(
      "Stopped pnpm dev.",
    );
  });
});
