import type { ConnectViewAuthor } from "@reintersect/effect/schema";
import type { PublicChatMessage } from "@reintersect/effect/types";
import type { PublicEventRow } from "./chatRows";
import { createUlid } from "@reintersect/database/ulid";
import { DateTime } from "effect";
import { describe, expect, it } from "vitest";
import { conversationItems } from "./conversationItems";

const BASE = Date.parse("2026-10-09T14:00:00.000Z");

const minute = (offset: number) => BASE + offset * 60_000;

const AUTHOR: ConnectViewAuthor = {
  id: "member_1",
  name: "Ana Kim",
  avatarUrl: null,
  kind: "member",
  workspaceName: "Acme",
  peerKind: null,
};

const message = (id: string, offset: number): PublicChatMessage => ({
  id,
  author: AUTHOR,
  createdAt: DateTime.unsafeMake(minute(offset)),
  editedAt: null,
  content: { type: "doc", content: [] },
  fileIds: [],
  gif: false,
  replyTo: null,
  reactions: [],
  cards: [],
});

const event = (kind: PublicEventRow["kind"], offset: number, extra: object = {}) =>
  ({
    id: createUlid(minute(offset)),
    kind,
    decisionId: null,
    reply: null,
    decision: null,
    call: null,
    agentConversation: null,
    ...extra,
  }) as PublicEventRow;

const CALL = {
  id: "call_1",
  title: "Pricing sync",
  startedAt: new Date(minute(2)),
  durationSeconds: 1500,
  _count: { participants: 3 },
};

const authorOf = () => AUTHOR;

describe("conversationItems", () => {
  it("keeps messages in order, shows a call once and places the Agreed moment by time", () => {
    const items = conversationItems({
      events: [
        event("reply", 0, { reply: { id: "m1" } }),
        event("callStarted", 2, { call: CALL }),
        event("callEnded", 3, { call: CALL }),
        event("callTopic", 3, { call: CALL }),
        event("reply", 4, { reply: { id: "m2" } }),
        event("reply", 6, { reply: { id: "dropped" } }),
        event("reply", 8, { reply: { id: "m3" } }),
      ],
      messages: [message("m1", 0), message("m2", 4), message("m3", 8)],
      card: {
        id: "post_1",
        agreed: { statement: "Ship on Thursday.", at: DateTime.unsafeMake(minute(5)), by: [] },
        decision: null,
      },
      authorOf,
    });

    expect(items.map(({ _tag }) => _tag)).toStrictEqual([
      "message",
      "call",
      "callTopic",
      "message",
      "agreed",
      "message",
    ]);
    expect(items[1]).toMatchObject({
      _tag: "call",
      id: "call_1",
      title: "Pricing sync",
      durationSeconds: 1500,
      participantCount: 3,
    });
    expect(items[2]).toMatchObject({ _tag: "callTopic", callTitle: "Pricing sync" });
    expect(items[4]).toMatchObject({ id: "agreed:post_1", statement: "Ship on Thursday." });
  });

  it("marks only the current Decision and gives a run its title and state, nothing else", () => {
    const items = conversationItems({
      events: [
        event("postResolved", 1, { decision: { id: "decision_old", titleText: "Old call" } }),
        event("postDecisionUpdated", 2, { decision: { id: "decision_1", titleText: "Ship it" } }),
        event("agentExecutionStarted", 3, {
          agentConversation: {
            id: "run_1",
            title: "Update the pricing table",
            state: {
              ongoingStreamId: null,
              generationRequestedAt: null,
              generationRequestedById: null,
              hasError: true,
              queuePausedAt: null,
              eventCount: 2,
              messageCount: 1,
              todos: null,
              todoListVersion: null,
              todoListCompletedAt: null,
            },
            member: { actor: null },
          },
        }),
        event("postMentioned", 4),
      ],
      messages: [],
      card: {
        id: "post_1",
        agreed: null,
        decision: {
          id: "decision_1",
          title: "Ship it",
          summary: "",
          resolvedAt: DateTime.unsafeMake(minute(2)),
          url: "",
        },
      },
      authorOf,
    });

    expect(items).toMatchObject([
      { _tag: "decision", decisionId: "decision_1", title: "Ship it" },
      { _tag: "run", title: "Update the pricing table", state: "failed", startedBy: null },
    ]);
    expect(Object.keys(items[1] ?? {}).sort()).toStrictEqual(
      ["_tag", "at", "id", "startedBy", "state", "title"].sort(),
    );
  });
});
