/// <reference types="jest" />

import type { ConversationTask } from "@/components/agents/panel/types";
import { betweenSteps, livePartOpen, waitingHolders } from "./turnWaiting";

const task = (overrides: Partial<ConversationTask> = {}): ConversationTask => ({
  id: "task-1",
  conversationId: "conversation-1",
  kind: "Monitor",
  state: "Running",
  description: "Wait for CI",
  toolCallId: "call-1",
  commandId: null,
  repositoryId: null,
  initiatedByMemberId: null,
  assistantMessageId: null,
  summary: null,
  activity: null,
  continuationState: "Disabled",
  continuationClaimId: null,
  continuationClaimedAt: null,
  continuationConsumedAt: null,
  subagentConversationId: null,
  harnessAgentId: null,
  startedAt: 1000,
  finishedAt: null,
  createdAt: 1000,
  updatedAt: 1000,
  ...overrides,
});

const shellWait = { type: "tool-bash", state: "input-available", toolCallId: "call-1" };

const subagentWaits = [
  { type: "tool-wait_agent", state: "input-available", toolCallId: "wait-call" },
  {
    type: "dynamic-tool",
    toolName: "wait_agent",
    state: "input-available",
    toolCallId: "wait-call",
  },
];

describe("livePartOpen", () => {
  it.each([
    shellWait,
    { type: "dynamic-tool", toolName: "bash", state: "input-available", toolCallId: "call-1" },
  ])("treats a matching Monitor's $type as waiting", (part) => {
    const running = [task()];
    const partOpen = livePartOpen([part], running);

    expect(partOpen).toBe(false);
    expect(waitingHolders({ turnLive: true, partOpen, running })).toEqual(running);
  });

  it("treats a tool matching a running Subagent as waiting", () => {
    expect(livePartOpen([shellWait], [task({ kind: "Subagent" })])).toBe(false);
  });

  it.each(subagentWaits)("treats $type as waiting on a running Subagent", (part) => {
    expect(livePartOpen([part], [task({ kind: "Subagent", toolCallId: "spawn-call" })])).toBe(
      false,
    );
    expect(livePartOpen([part], [task()])).toBe(true);
    expect(livePartOpen([part])).toBe(true);
  });

  it.each([
    { type: "text", state: "streaming" },
    { type: "reasoning", state: "streaming" },
    { ...shellWait, state: "input-streaming" },
    { ...shellWait, state: "approval-requested" },
    { ...shellWait, state: "approval-responded" },
    { ...shellWait, preliminary: true },
    { ...shellWait, state: "output-available", preliminary: true },
    { ...shellWait, toolCallId: "unrelated-call" },
  ])("keeps mixed active $type/$state work open", (part) => {
    const running = [task()];
    const partOpen = livePartOpen([shellWait, part], running);

    expect(partOpen).toBe(true);
    expect(waitingHolders({ turnLive: true, partOpen, running })).toEqual([]);
  });

  it.each(subagentWaits)("does not hide active states on $type", (part) => {
    const running = [task({ kind: "Subagent" })];

    expect(livePartOpen([{ ...part, state: "input-streaming" }], running)).toBe(true);
    expect(livePartOpen([{ ...part, state: "approval-requested" }], running)).toBe(true);
    expect(livePartOpen([{ ...part, state: "approval-responded" }], running)).toBe(true);
    expect(livePartOpen([{ ...part, state: "output-available", preliminary: true }], running)).toBe(
      true,
    );
  });

  it("keeps untracked tool calls open", () => {
    expect(livePartOpen([shellWait])).toBe(true);
    expect(livePartOpen([shellWait], [task({ toolCallId: "other-call" })])).toBe(true);
    expect(livePartOpen([{ type: "tool-bash", state: "input-available" }], [task()])).toBe(true);
    expect(livePartOpen([shellWait], [task({ toolCallId: null })])).toBe(true);
  });

  it.each(["Command", "BackgroundCommand", "RepositorySetup"] as const)(
    "does not suppress a tool matching a running %s task",
    (kind) => {
      expect(livePartOpen([shellWait], [task({ kind })])).toBe(true);
    },
  );

  it.each(["Completed", "Failed", "Cancelled", "Lost"] as const)(
    "does not suppress tools for %s holders",
    (state) => {
      expect(livePartOpen([shellWait], [task({ state })])).toBe(true);
      expect(livePartOpen(subagentWaits, [task({ kind: "Subagent", state })])).toBe(true);
    },
  );

  it("keeps settled parts and step-gap detection unchanged", () => {
    const parts = [
      { type: "text", state: "done" },
      { type: "reasoning", state: "done" },
      { ...shellWait, state: "output-available" },
    ];

    expect(livePartOpen(parts)).toBe(false);
    expect(livePartOpen([])).toBe(false);
    expect(betweenSteps(parts)).toBe(true);
    expect(betweenSteps([shellWait])).toBe(false);
  });
});

describe("waitingHolders", () => {
  it("includes only running Monitor and Subagent tasks", () => {
    const monitor = task();
    const subagent = task({ id: "subagent-1", kind: "Subagent" });
    const running = [
      monitor,
      task({ kind: "Command" }),
      task({ state: "Completed" }),
      task({ kind: "Subagent", state: "Completed" }),
      subagent,
    ];

    expect(waitingHolders({ turnLive: true, partOpen: false, running })).toEqual([
      monitor,
      subagent,
    ]);
  });

  it("requires a live turn without active work", () => {
    const running = [task()];

    expect(waitingHolders({ turnLive: false, partOpen: false, running })).toEqual([]);
    expect(waitingHolders({ turnLive: true, partOpen: true, running })).toEqual([]);
  });
});
