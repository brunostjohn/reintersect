import type { HomeBriefEvent } from "@reintersect/effect/schema";
import { describe, expect, it } from "@effect/vitest";
import {
  HOME_BRIEF_PROMPT_VERSION,
  homeBriefEventHandles,
  homeBriefPrompt,
} from "#home/briefPrompt";

const PREVIOUS_PROMPT_VERSION = "2026-10-11.1";

const OUTCOME_LINE = "Opened PR #12 in reintersect/api.";

const run = (id: string, outcomeLine: string | null): HomeBriefEvent => ({
  _tag: "agentRun",
  id,
  conversationId: "chat-id",
  title: "Rate limits",
  circleId: null,
  circleName: null,
  agentKind: "claudeCode",
  outcome: "changes",
  outcomeLine,
  at: Date.UTC(2031, 0, 11, 2),
  participantIds: ["member-id-ada"],
  messageCount: 2,
  messageIds: ["message-id-prompt", "message-id-reply"],
});

const DECIDED: HomeBriefEvent = {
  _tag: "decided",
  id: "change-id",
  postId: "post-id",
  title: "Pricing",
  circleId: "circle-id",
  circleName: "Product",
  actorName: "Kai",
  messageId: "why-message-id",
  at: Date.UTC(2031, 0, 11, 3),
  participantIds: ["member-id-kai"],
  messageCount: 3,
  messageIds: ["message-id-1", "message-id-2", "message-id-3"],
  agentKind: null,
};

const RECAP: HomeBriefEvent = {
  _tag: "recap",
  id: "call-id",
  callId: "call-id",
  title: "Weekly sync",
  circleId: "circle-id",
  circleName: "Product",
  at: Date.UTC(2031, 0, 11, 4),
  participantIds: ["member-id-theo"],
  messageCount: 0,
  messageIds: [],
  agentKind: null,
};

const EVENTS = [run("run-event-id", OUTCOME_LINE), run("quiet-event-id", null), DECIDED, RECAP];

const eventsIn = (prompt: string): unknown =>
  JSON.parse(prompt.slice(prompt.indexOf("<events>") + 8, prompt.indexOf("</events>")));

describe("homeBriefPrompt", () => {
  it("changed its version when the model started seeing what a run did", () => {
    expect(HOME_BRIEF_PROMPT_VERSION).not.toBe(PREVIOUS_PROMPT_VERSION);
  });

  it("names events by their place in the list", () => {
    expect(
      homeBriefEventHandles(EVENTS).map(([handle, event]) => [handle, event.id]),
    ).toStrictEqual([
      ["e1", "run-event-id"],
      ["e2", "quiet-event-id"],
      ["e3", "change-id"],
      ["e4", "call-id"],
    ]);
  });

  it("shows the model what an agent run did", () => {
    expect(eventsIn(homeBriefPrompt(EVENTS))).toStrictEqual([
      {
        id: "e1",
        title: "Rate limits",
        circle: null,
        at: "2031-01-11T02:00:00.000Z",
        kind: "agent run",
        agentName: "Claude Code",
        outcome: "changes",
        whatItDid: OUTCOME_LINE,
      },
      {
        id: "e2",
        title: "Rate limits",
        circle: null,
        at: "2031-01-11T02:00:00.000Z",
        kind: "agent run",
        agentName: "Claude Code",
        outcome: "changes",
        whatItDid: null,
      },
      {
        id: "e3",
        title: "Pricing",
        circle: "Product",
        at: "2031-01-11T03:00:00.000Z",
        kind: "made a decision",
        by: "Kai",
      },
      {
        id: "e4",
        title: "Weekly sync",
        circle: "Product",
        at: "2031-01-11T04:00:00.000Z",
        kind: "call recap ready",
      },
    ]);
  });

  it("keeps every id out of the prompt", () => {
    const prompt = homeBriefPrompt(EVENTS);
    const ids = EVENTS.flatMap((event) => [
      event.id,
      event.circleId,
      ...event.participantIds,
      ...event.messageIds,
    ]);

    expect(
      [...ids, "chat-id", "post-id", "why-message-id"].filter(
        (id) => id !== null && prompt.includes(id),
      ),
    ).toStrictEqual([]);
  });
});
