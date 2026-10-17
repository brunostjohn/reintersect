/// <reference types="jest" />

// biome-ignore-all lint/correctness/noUndeclaredVariables: the jest object is injected by the jest-expo runtime (typed via the reference above)

import type { JSONContent } from "@tiptap/core";
import type { RunCardState } from "@/components/chat/model/types";
import { m } from "@reintersect/copy/messages";
import { chatRunRoute, runCardNeeded, runStateLabel } from "./runCard";

jest.mock("@reintersect/tiptap/isomorphic", () => ({
  findAgentBlocks: (content: { content?: ReadonlyArray<{ type: string; attrs?: unknown }> }) =>
    (content.content ?? []).filter(({ type }) => type === "agentBlock").map(({ attrs }) => attrs),
}));

const RUN = {
  runId: "run-1",
  conversationId: null,
  title: "Fix the flaky test",
  state: "running" as const,
  startedBy: {
    actorId: "member-kai",
    name: "Kai",
    shortName: "Kai",
    identity: {
      kind: "agent" as const,
      id: "reintersect",
      name: "Reintersect",
      subtitle: null,
      avatarId: "reintersect",
      href: undefined,
    },
    isViewer: false,
  },
  startedAt: 0,
  finishedAt: null,
  latestStep: null,
  pullRequest: null,
  href: "/agents/run-1",
};

const doc = (...content: ReadonlyArray<JSONContent>) => ({
  type: "doc",
  content: [...content],
});

describe("runCardNeeded", () => {
  it("shows the card when the body doesn't hold the run block", () => {
    expect(runCardNeeded({ run: RUN, sourceContent: doc({ type: "paragraph" }) })).toBe(true);
  });

  it("skips the card when the body already holds that run", () => {
    const sourceContent = doc({ type: "agentBlock", attrs: { kind: "run", id: "run-1" } });

    expect(runCardNeeded({ run: RUN, sourceContent })).toBe(false);
  });

  it("needs a run", () => {
    expect(runCardNeeded({ run: null, sourceContent: doc() })).toBe(false);
  });
});

describe("runStateLabel", () => {
  it.each<[RunCardState, string]>([
    ["queued", m.circles_run_starting()],
    ["running", m.common_status_running()],
    ["needsInput", m.circles_run_needs_answer()],
    ["succeeded", m.mobile_conversation_agent_run_finished()],
    ["failed", m.common_status_failed()],
    ["stopped", m.agents_activity_command_status_stopped()],
  ])("labels %s", (state, label) => {
    expect(runStateLabel(state)).toBe(label);
  });
});

it("opens the run as an agent chat", () => {
  expect(chatRunRoute(RUN)).toBe("/agent/run-1");
});
