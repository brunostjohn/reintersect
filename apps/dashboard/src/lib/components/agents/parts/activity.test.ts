import type { ReasoningShape } from "@reintersect/database/agentFixtures";
import type { ToolProvider } from "$lib/components/agents/parts/activity";
import { REASONING_TEXT, TOOL_PART_STATES } from "@reintersect/database/agentFixtures";
import { describe, expect, it } from "vitest";
import {
  getConnectionActivity,
  getMultiChoiceActivity,
  getMultiExecuteActivity,
  getMultiExecuteToolSlugs,
  getReasoningActivity,
  getSearchToolsActivity,
  getWorkbenchActivity,
} from "$lib/components/agents/parts/activity";

const workbenchPart = (state: string, thought: string | undefined = "Inspect the data") =>
  ({
    type: "tool-COMPOSIO_REMOTE_WORKBENCH",
    state,
    toolCallId: "workbench-1",
    input: thought === undefined ? {} : { thought },
  }) as unknown as Parameters<typeof getWorkbenchActivity>[0];

const searchPart = (state: string, queries?: { use_case: string }[]) =>
  ({
    type: "tool-COMPOSIO_SEARCH_TOOLS",
    state,
    toolCallId: "search-1",
    input: queries ? { queries } : undefined,
  }) as unknown as Parameters<typeof getSearchToolsActivity>[0];

const multiExecutePart = (state: string, tools: { tool_slug: string }[]) =>
  ({
    type: "tool-COMPOSIO_MULTI_EXECUTE_TOOL",
    state,
    toolCallId: "multi-1",
    input: { tools },
  }) as unknown as Parameters<typeof getMultiExecuteToolSlugs>[0];

const multiChoicePart = (state: string, questions = [{ question: "Which inbox?" }]) =>
  ({
    type: "tool-multiChoice",
    state,
    toolCallId: "choice-1",
    input: { questions },
  }) as unknown as Parameters<typeof getMultiChoiceActivity>[0];

const CONNECTION_OUTCOMES = ["connected", "alreadyConnected", "cancelled", "failed"] as const;

const connectionPart = (
  state: string,
  outcome: (typeof CONNECTION_OUTCOMES)[number] = "connected",
  reason = "The user closed the popup.",
) =>
  ({
    type: "tool-createConnection",
    state,
    toolCallId: "connect-1",
    input: { toolkitSlug: "gmail" },
    output: state === "output-available" ? { outcome, reason } : undefined,
  }) as unknown as Parameters<typeof getConnectionActivity>[0];

const reasoningPart = (shape: ReasoningShape, state: "streaming" | "done") =>
  ({ type: "reasoning", state, text: REASONING_TEXT[shape] }) as unknown as Parameters<
    typeof getReasoningActivity
  >[0];

const GMAIL = { toolkitSlug: "gmail", name: "Gmail" };
const LINEAR = { toolkitSlug: "linear", name: "Linear" };
const GMAIL_TOOLKIT = { slug: "gmail", name: "Gmail" };

describe("getWorkbenchActivity", () => {
  it("withholds a half-streamed thought so the label cannot rewrite itself", () => {
    expect(getWorkbenchActivity(workbenchPart("input-streaming")).label).toBe("Using workbench...");
  });

  it("uses the thought once the input has finished streaming", () => {
    expect(getWorkbenchActivity(workbenchPart("input-available")).label).toBe(
      "Using workbench to inspect the data...",
    );
  });

  it("keeps one icon for the whole life of the step", () => {
    const icons = ["input-streaming", "input-available", "output-available"].map(
      (state) => getWorkbenchActivity(workbenchPart(state)).icon.type,
    );

    expect(new Set(icons)).toEqual(new Set(["workbench"]));
  });

  it("does not stack punctuation on a thought the model already ended", () => {
    expect(getWorkbenchActivity(workbenchPart("input-available", "Inspect the data.")).label).toBe(
      "Using workbench to inspect the data...",
    );
    expect(getWorkbenchActivity(workbenchPart("output-available", "Inspect the data.")).label).toBe(
      "Used workbench to inspect the data.",
    );
  });
});

describe("getSearchToolsActivity", () => {
  it("withholds half-streamed queries", () => {
    expect(
      getSearchToolsActivity(searchPart("input-streaming", [{ use_case: "find issues" }])).label,
    ).toBe("Searching for tools...");
  });

  it("keeps one icon for the whole life of the step", () => {
    const icons = ["input-streaming", "input-available", "output-available"].map(
      (state) => getSearchToolsActivity(searchPart(state, [{ use_case: "find issues" }])).icon.type,
    );

    expect(new Set(icons)).toEqual(new Set(["search"]));
  });

  it("only reaches for terminal punctuation once the step is terminal", () => {
    expect(
      getSearchToolsActivity(searchPart("input-available", [{ use_case: "find issues" }])).label,
    ).toBe("Searching for a tool that can find issues...");
    expect(
      getSearchToolsActivity(searchPart("output-available", [{ use_case: "find issues" }])).label,
    ).toBe("Searched for a tool that can find issues.");
  });

  it("does not double the period when the model ends its own use case", () => {
    expect(
      getSearchToolsActivity(searchPart("output-available", [{ use_case: "find issues." }])).label,
    ).toBe("Searched for a tool that can find issues.");
    expect(
      getSearchToolsActivity(searchPart("input-available", [{ use_case: "find issues." }])).label,
    ).toBe("Searching for a tool that can find issues...");
  });
});

describe("getMultiChoiceActivity", () => {
  it("stays open-ended while the questions are still the user's to answer", () => {
    expect(getMultiChoiceActivity(multiChoicePart("input-available")).label).toBe(
      "Asking question...",
    );
    expect(getMultiChoiceActivity(multiChoicePart("approval-requested")).label).toBe(
      "Asking question...",
    );
  });

  it("closes the sentence once the questions are answered or abandoned", () => {
    expect(getMultiChoiceActivity(multiChoicePart("output-available")).label).toBe(
      "Asked 1 question.",
    );
    expect(getMultiChoiceActivity(multiChoicePart("output-error")).label).toBe("Questions failed.");
    expect(getMultiChoiceActivity(multiChoicePart("output-denied")).label).toBe(
      "Questions declined.",
    );
  });
});

describe("getConnectionActivity", () => {
  it("stays open-ended while the connection is still pending", () => {
    expect(getConnectionActivity(connectionPart("input-available"), GMAIL_TOOLKIT).label).toBe(
      "Requesting access to Gmail...",
    );
    expect(getConnectionActivity(connectionPart("approval-requested"), GMAIL_TOOLKIT).label).toBe(
      "Requesting access to Gmail...",
    );
  });

  it("closes the sentence on every settled outcome", () => {
    const label = (outcome: (typeof CONNECTION_OUTCOMES)[number]) =>
      getConnectionActivity(connectionPart("output-available", outcome), GMAIL_TOOLKIT).label;

    expect(label("connected")).toBe("Connected Gmail.");
    expect(label("alreadyConnected")).toBe("Gmail was already connected.");
    expect(label("cancelled")).toBe("Declined to connect Gmail.");
    expect(getConnectionActivity(connectionPart("output-error"), GMAIL_TOOLKIT).label).toBe(
      "Connection request failed.",
    );
  });

  it("does not double the period on a failure reason that already ends one", () => {
    const failureLabel = (reason: string) =>
      getConnectionActivity(connectionPart("output-available", "failed", reason), GMAIL_TOOLKIT)
        .label;

    expect(failureLabel("The user closed the popup.")).toBe(
      "Couldn't connect Gmail — The user closed the popup.",
    );
    expect(failureLabel("The user closed the popup")).toBe(
      "Couldn't connect Gmail — The user closed the popup.",
    );
  });
});

describe("getMultiExecuteActivity", () => {
  it("closes the sentence once the tool calls have settled", () => {
    const settled = (providers: ToolProvider[], totalCalls: number) =>
      getMultiExecuteActivity({
        state: "output-available",
        totalCalls,
        providers,
        metadataReady: true,
      }).label;

    expect(settled([GMAIL], 1)).toBe("Used Gmail.");
    expect(settled([GMAIL], 3)).toBe("Used Gmail 3 times.");
    expect(settled([GMAIL, LINEAR], 4)).toBe("Used Gmail and Linear across 4 tool calls.");
  });

  it("closes the sentence even before the toolkit names resolve", () => {
    expect(
      getMultiExecuteActivity({
        state: "output-available",
        totalCalls: 2,
        providers: [],
        metadataReady: false,
      }).label,
    ).toBe("Used tools.");
  });
});

describe("getReasoningActivity", () => {
  it("marks a heading-only step as ongoing while it is still streaming", () => {
    expect(getReasoningActivity(reasoningPart("provisionalHeading", "streaming")).label).toBe(
      "Planning the retry ladder...",
    );
    expect(getReasoningActivity(reasoningPart("closedHeadingOnly", "streaming")).label).toBe(
      "Planning the retry ladder...",
    );
  });

  it("closes a heading-only step once it settles", () => {
    expect(getReasoningActivity(reasoningPart("provisionalHeading", "done")).label).toBe(
      "Planning the retry ladder.",
    );
    expect(getReasoningActivity(reasoningPart("closedHeadingOnly", "done")).label).toBe(
      "Planning the retry ladder.",
    );
  });

  it("keeps the existing wording for a step that has a body", () => {
    expect(getReasoningActivity(reasoningPart("descriptiveWithDetail", "streaming")).label).toBe(
      "Thinking about the retry ladder...",
    );
    expect(getReasoningActivity(reasoningPart("descriptiveWithDetail", "done")).label).toBe(
      "Thought about the retry ladder.",
    );
  });
});

describe("getMultiExecuteToolSlugs", () => {
  it("yields nothing while the input is still streaming so truncated slugs never resolve", () => {
    expect(
      getMultiExecuteToolSlugs(
        multiExecutePart("input-streaming", [{ tool_slug: "GMAIL_FETCH_EM" }]),
      ),
    ).toEqual([]);
  });

  it("yields the slugs once the input is complete", () => {
    expect(
      getMultiExecuteToolSlugs(
        multiExecutePart("input-available", [{ tool_slug: "GMAIL_FETCH_EMAILS" }]),
      ),
    ).toEqual(["GMAIL_FETCH_EMAILS"]);
  });
});

const TERMINAL_PUNCTUATION = /(\.\.\.|[.!?…])$/;

const REASONING_SHAPES = Object.keys(REASONING_TEXT) as ReasoningShape[];

const EVERY_STEP_LABEL = [
  ...TOOL_PART_STATES.flatMap((state) => [
    {
      name: `search.query.${state}`,
      activity: getSearchToolsActivity(searchPart(state, [{ use_case: "find issues" }])),
    },
    { name: `search.noQuery.${state}`, activity: getSearchToolsActivity(searchPart(state)) },
    {
      name: `search.manyQueries.${state}`,
      activity: getSearchToolsActivity(searchPart(state, [{ use_case: "a" }, { use_case: "b" }])),
    },
    { name: `workbench.thought.${state}`, activity: getWorkbenchActivity(workbenchPart(state)) },
    {
      name: `workbench.noThought.${state}`,
      activity: getWorkbenchActivity(workbenchPart(state, undefined)),
    },
    { name: `multiChoice.one.${state}`, activity: getMultiChoiceActivity(multiChoicePart(state)) },
    {
      name: `multiChoice.many.${state}`,
      activity: getMultiChoiceActivity(
        multiChoicePart(state, [{ question: "a" }, { question: "b" }]),
      ),
    },
    {
      name: `multiExecute.oneProvider.${state}`,
      activity: getMultiExecuteActivity({
        state,
        totalCalls: 1,
        providers: [GMAIL],
        metadataReady: true,
      }),
    },
    {
      name: `multiExecute.repeated.${state}`,
      activity: getMultiExecuteActivity({
        state,
        totalCalls: 3,
        providers: [GMAIL],
        metadataReady: true,
      }),
    },
    {
      name: `multiExecute.manyProviders.${state}`,
      activity: getMultiExecuteActivity({
        state,
        totalCalls: 4,
        providers: [GMAIL, LINEAR],
        metadataReady: true,
      }),
    },
    {
      name: `multiExecute.pendingMetadata.${state}`,
      activity: getMultiExecuteActivity({
        state,
        totalCalls: 2,
        providers: [],
        metadataReady: false,
      }),
    },
    ...CONNECTION_OUTCOMES.flatMap((outcome) => [
      {
        name: `connection.named.${outcome}.${state}`,
        activity: getConnectionActivity(connectionPart(state, outcome), GMAIL_TOOLKIT),
      },
      {
        name: `connection.unnamed.${outcome}.${state}`,
        activity: getConnectionActivity(connectionPart(state, outcome), undefined),
      },
    ]),
  ]),
  ...REASONING_SHAPES.flatMap((shape) =>
    (["streaming", "done"] as const).map((state) => ({
      name: `reasoning.${shape}.${state}`,
      activity: getReasoningActivity(reasoningPart(shape, state)),
    })),
  ),
];

describe("every chain step label", () => {
  it.each(EVERY_STEP_LABEL)("ends $name in a period or an ellipsis", ({ activity }) => {
    expect(activity.label).toMatch(TERMINAL_PUNCTUATION);
  });
});
