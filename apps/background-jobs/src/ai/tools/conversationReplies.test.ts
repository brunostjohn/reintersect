import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { memberActorRow } from "#testFixtures/actors";
import { resolveReply } from "./conversationReplies";

const ARRIVED_AT = new Date("2026-10-12T09:00:00.000Z");

const SAID_AT = new Date("2026-10-05T14:00:00.000Z");

const replyRow = (saidAt: Date | null) => ({
  id: "reply-1",
  postId: "conversation-1",
  repliesToId: null,
  replyToMessageId: null,
  streamEntry: null,
  replyToMessage: null,
  content: {
    type: "doc",
    content: [{ type: "paragraph", content: [{ type: "text", text: "Friday works for me" }] }],
  },
  createdAt: ARRIVED_AT,
  saidAt,
  author: memberActorRow({ id: "member-ada", user: { firstName: "Ada", lastName: "Lovelace" } }),
});

const resolvedAt = (saidAt: Date | null) =>
  Effect.map(
    resolveReply({ postId: "conversation-1", reply: replyRow(saidAt), teamSlug: "launch" }),
    ({ createdAt }) => createdAt,
  );

describe("resolveReply", () => {
  it.effect("tells the agent when a reply moved in from a DM was said", () =>
    Effect.gen(function* () {
      expect(yield* resolvedAt(SAID_AT)).toStrictEqual(SAID_AT);
    }),
  );

  it.effect("keeps the sent time for every other reply", () =>
    Effect.gen(function* () {
      expect(yield* resolvedAt(null)).toStrictEqual(ARRIVED_AT);
    }),
  );
});
