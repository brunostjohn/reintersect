import type { LiveItem, LivePart, LiveSegmentRow } from "$lib/components/agents/live";
import type { TurnView } from "$lib/components/agents/turns";
import type { ConversationTask } from "./types";
import { describe, expect, it, vi } from "vitest";
import { conversationTask } from "./taskFixtures";
import { turnBetweenSteps, turnPartOpen, turnWaitingHolders, waitingLabel } from "./turnWaiting";

const MESSAGE_ID = "assistant-live";

const OTHER_MESSAGE_ID = "assistant-earlier";

const part = (fields: Record<string, unknown>) => fields as unknown as LivePart;

const hold = (fields: Partial<ConversationTask> & Pick<ConversationTask, "id" | "kind">) =>
  conversationTask({ assistantMessageId: MESSAGE_ID, startedAt: 1000, ...fields });

const PR_CHECKS = hold({
  id: "pr-checks",
  toolCallId: "watch-pr",
  kind: "Monitor",
  description: "PR 1948 checks",
});

const waitingFor = (tasks: ReadonlyArray<ConversationTask>, partOpen = false) =>
  turnWaitingHolders({ turnLive: true, partOpen: () => partOpen, tasks });

const liveItem = (itemPart: LivePart, partIndex: number): LiveItem => ({
  key: `item-${partIndex}`,
  partIndex,
  stepIndex: 0,
  hidden: false,
  part: itemPart,
  preview: {} as LiveItem["preview"],
});

const segmentRow = (
  fields: Partial<LiveSegmentRow["assistantSegment"]> &
    Pick<LiveSegmentRow["assistantSegment"], "anchor" | "kind">,
): LiveSegmentRow => ({
  id: `row-${fields.anchor}`,
  parentId: "turn",
  sortPath: `path-${fields.anchor}`,
  assistantSegmentId: `segment-${fields.anchor}`,
  key: `key-${fields.anchor}`,
  live: true,
  assistantSegment: {
    id: `segment-${fields.anchor}`,
    conversationId: "conversation-fixture",
    assistantMessageId: MESSAGE_ID,
    complete: false,
    firstStepIndex: 0,
    lastStepIndex: 0,
    part: null,
    summary: null,
    ...fields,
  },
});

const turnOf = (
  items: Readonly<Record<number, ReadonlyArray<LivePart>>>,
  lastChainAnchor?: number,
) => ({
  messageId: MESSAGE_ID,
  summary: (lastChainAnchor === undefined
    ? undefined
    : {
        lastSegment: { kind: "chain", anchor: lastChainAnchor },
      }) as unknown as TurnView["summary"],
  liveItems: (anchor: number) =>
    (items[anchor] ?? []).map((itemPart, offset) => liveItem(itemPart, anchor + offset)),
});

const SETTLED_TOOL = part({ type: "tool-Monitor", state: "output-available", output: {} });

const DONE_TEXT = part({ type: "text", text: "I'll keep an eye on CI.", state: "done" });

describe("turnWaitingHolders", () => {
  it("waits on a running monitor once the live turn's last step has finished", () => {
    expect(waitingFor([PR_CHECKS])).toStrictEqual([PR_CHECKS]);
  });

  it("waits on a running subagent the same way", () => {
    const review = hold({ id: "review", kind: "Subagent", description: "Review the diff" });

    expect(waitingFor([review])).toStrictEqual([review]);
  });

  it("does not wait while a text or tool part is still streaming", () => {
    expect(waitingFor([PR_CHECKS], true)).toStrictEqual([]);
  });

  it("does not wait without a running monitor or subagent", () => {
    expect(
      waitingFor([
        hold({ id: "done", kind: "Monitor", state: "Completed" }),
        hold({ id: "failed", kind: "Subagent", state: "Failed" }),
        hold({ id: "stopped", kind: "Monitor", state: "Cancelled" }),
        hold({ id: "server", kind: "BackgroundCommand" }),
        hold({ id: "tests", kind: "Command" }),
        hold({ id: "setup", kind: "RepositorySetup" }),
      ]),
    ).toStrictEqual([]);
  });

  it("keeps waiting on a monitor started before a steer split the reply", () => {
    const earlier = hold({
      id: "earlier",
      kind: "Monitor",
      description: "Deploy logs",
      assistantMessageId: OTHER_MESSAGE_ID,
    });

    expect(waitingFor([earlier])).toStrictEqual([earlier]);
  });

  it("never waits on a settled turn and skips the part check", () => {
    const partOpen = vi.fn(() => false);

    expect(turnWaitingHolders({ turnLive: false, partOpen, tasks: [PR_CHECKS] })).toStrictEqual([]);
    expect(partOpen).not.toHaveBeenCalled();
  });

  it("skips the part check when nothing holds the turn", () => {
    const partOpen = vi.fn(() => false);

    turnWaitingHolders({ turnLive: true, partOpen, tasks: [] });

    expect(partOpen).not.toHaveBeenCalled();
  });

  it("lists several holders oldest first", () => {
    const review = hold({ id: "review", kind: "Subagent", startedAt: 3000 });
    const deploy = hold({ id: "deploy", kind: "Monitor", startedAt: 2000 });

    expect(waitingFor([review, deploy, PR_CHECKS]).map(({ id }) => id)).toStrictEqual([
      "pr-checks",
      "deploy",
      "review",
    ]);
  });
});

describe("waitingLabel", () => {
  it("names one monitor by what it watches", () => {
    expect(waitingLabel([PR_CHECKS])).toBe("Waiting for PR 1948 checks");
    expect(waitingLabel([hold({ id: "logs", kind: "Monitor", description: "Deploy logs" })])).toBe(
      "Waiting for deploy logs",
    );
  });

  it("names a subagent by its task", () => {
    expect(
      waitingLabel([hold({ id: "review", kind: "Subagent", description: "Review the diff" })]),
    ).toBe("Waiting for a subagent to review the diff");
    expect(waitingLabel([hold({ id: "quiet", kind: "Subagent" })])).toBe("Waiting for a subagent");
  });

  it("falls back to a monitor when it has no description", () => {
    expect(waitingLabel([hold({ id: "blank", kind: "Monitor", description: "  " })])).toBe(
      "Waiting for a monitor",
    );
  });

  it("shows the first holder and counts the rest", () => {
    const deploy = hold({ id: "deploy", kind: "Monitor", description: "Deploy logs" });
    const review = hold({ id: "review", kind: "Subagent", description: "Review the diff" });

    expect(waitingLabel([PR_CHECKS, deploy, review])).toBe("Waiting for PR 1948 checks and 2 more");
    expect(waitingLabel([PR_CHECKS, deploy])).toBe("Waiting for PR 1948 checks and 1 more");
  });

  it("is empty with nothing to wait on", () => {
    expect(waitingLabel([])).toBe("");
  });
});

describe("an open part in a live chain", () => {
  const openWith = (chainPart: LivePart) =>
    turnPartOpen({
      turn: turnOf({ 1: [chainPart] }),
      tailRows: [segmentRow({ anchor: 1, kind: "chain" })],
    });

  it.each([
    ["streaming text", { type: "text", text: "Checking", state: "streaming" }, true],
    ["finished text", { type: "text", text: "Done", state: "done" }, false],
    ["streaming reasoning", { type: "reasoning", text: "Hmm", state: "streaming" }, true],
    ["finished reasoning", { type: "reasoning", text: "Hmm", state: "done" }, false],
    ["a tool call still arriving", { type: "tool-bash", state: "input-streaming" }, true],
    ["a running tool call", { type: "tool-bash", state: "input-available" }, true],
    ["a tool awaiting approval", { type: "tool-bash", state: "approval-requested" }, true],
    ["a settled tool call", { type: "tool-bash", state: "output-available" }, false],
    ["a failed tool call", { type: "tool-bash", state: "output-error" }, false],
    [
      "a tool still streaming output",
      { type: "tool-Agent", state: "output-available", preliminary: true },
      true,
    ],
    ["a running dynamic tool", { type: "dynamic-tool", state: "input-available" }, true],
    ["a step boundary", { type: "step-start" }, false],
  ] as const)("reads %s as open: %s", (_name, fields, open) => {
    expect(openWith(part(fields))).toBe(open);
  });
});

describe("turnPartOpen", () => {
  const watching = part({
    type: "tool-bash",
    toolCallId: PR_CHECKS.toolCallId,
    state: "input-available",
  });

  it("shows waiting while the tracked foreground watch is still open", () => {
    const options = {
      turn: turnOf({ 1: [watching] }),
      tailRows: [segmentRow({ anchor: 1, kind: "chain" })],
    };

    expect(turnPartOpen(options, [PR_CHECKS])).toBe(false);
    expect(turnPartOpen(options)).toBe(true);
  });

  it("does not treat completed tasks or generic commands as waiting holders", () => {
    const options = {
      turn: turnOf({ 1: [watching] }),
      tailRows: [segmentRow({ anchor: 1, kind: "chain" })],
    };

    expect(turnPartOpen(options, [{ ...PR_CHECKS, state: "Completed" }])).toBe(true);
    expect(turnPartOpen(options, [{ ...PR_CHECKS, kind: "Command" }])).toBe(true);
  });

  it("still suppresses waiting when another tool or text is active alongside a watch", () => {
    const otherTool = part({ type: "tool-bash", toolCallId: "other", state: "input-available" });
    const text = part({ type: "text", text: "Checking the logs", state: "streaming" });

    for (const active of [otherTool, text]) {
      expect(
        turnPartOpen(
          {
            turn: turnOf({ 1: [watching, active] }),
            tailRows: [segmentRow({ anchor: 1, kind: "chain" })],
          },
          [PR_CHECKS],
        ),
      ).toBe(true);
    }
  });

  it("shows waiting for an explicit subagent wait, but not its approval or input stream", () => {
    const subagent = hold({ id: "review", kind: "Subagent", toolCallId: "spawn" });

    for (const state of ["input-available", "input-streaming", "approval-requested"]) {
      expect(
        turnPartOpen(
          {
            turn: turnOf({ 1: [part({ type: "tool-wait_agent", toolCallId: "wait", state })] }),
            tailRows: [segmentRow({ anchor: 1, kind: "chain" })],
          },
          [subagent],
        ),
      ).toBe(state !== "input-available");
    }
  });

  it("is closed once every live part of the turn has settled", () => {
    const tailRows = [
      segmentRow({ anchor: 1, kind: "chain" }),
      segmentRow({ anchor: 2, kind: "text", part: DONE_TEXT }),
    ];

    expect(turnPartOpen({ turn: turnOf({ 1: [SETTLED_TOOL] }), tailRows })).toBe(false);
  });

  it("is open while the reply text streams", () => {
    const streaming = part({ type: "text", text: "CI is", state: "streaming" });
    const tailRows = [segmentRow({ anchor: 2, kind: "text", part: streaming })];

    expect(turnPartOpen({ turn: turnOf({}), tailRows })).toBe(true);
  });

  it("is open while a tool in a live chain runs", () => {
    const running = part({ type: "tool-bash", state: "input-available" });
    const tailRows = [segmentRow({ anchor: 3, kind: "chain" })];

    expect(turnPartOpen({ turn: turnOf({ 3: [SETTLED_TOOL, running] }), tailRows })).toBe(true);
  });

  it("reads the persisted open chain too", () => {
    const thinking = part({ type: "reasoning", text: "Next", state: "streaming" });

    expect(turnPartOpen({ turn: turnOf({ 1: [thinking] }, 1), tailRows: [] })).toBe(true);
  });

  it("ignores another turn's live rows", () => {
    const streaming = part({ type: "text", text: "Earlier", state: "streaming" });
    const tailRows = [
      segmentRow({
        anchor: 2,
        kind: "text",
        part: streaming,
        assistantMessageId: OTHER_MESSAGE_ID,
      }),
    ];

    expect(turnPartOpen({ turn: turnOf({}), tailRows })).toBe(false);
  });
});

describe("turnBetweenSteps", () => {
  const STEP_START = part({ type: "step-start" });

  it("is between steps while the model owes a reply to a tool result", () => {
    const tailRows = [segmentRow({ anchor: 1, kind: "chain" })];

    expect(
      turnBetweenSteps({ turn: turnOf({ 1: [DONE_TEXT, SETTLED_TOOL, STEP_START] }), tailRows }),
    ).toBe(true);
  });

  it("is not between steps once the model answered after its last tool", () => {
    const tailRows = [
      segmentRow({ anchor: 1, kind: "chain" }),
      segmentRow({ anchor: 3, kind: "text", part: DONE_TEXT }),
    ];

    expect(turnBetweenSteps({ turn: turnOf({ 1: [SETTLED_TOOL] }), tailRows })).toBe(false);
  });

  it("reads an answer already written after the live chain", () => {
    const turn = {
      ...turnOf({ 1: [SETTLED_TOOL] }),
      summary: { lastSegment: { kind: "text", anchor: 4 } } as unknown as TurnView["summary"],
    };

    expect(turnBetweenSteps({ turn, tailRows: [segmentRow({ anchor: 1, kind: "chain" })] })).toBe(
      false,
    );
  });

  it("is not between steps with nothing live or a tool still running", () => {
    const running = part({ type: "tool-bash", state: "input-available" });

    expect(turnBetweenSteps({ turn: turnOf({}), tailRows: [] })).toBe(false);
    expect(
      turnBetweenSteps({
        turn: turnOf({ 1: [running] }),
        tailRows: [segmentRow({ anchor: 1, kind: "chain" })],
      }),
    ).toBe(false);
  });
});
