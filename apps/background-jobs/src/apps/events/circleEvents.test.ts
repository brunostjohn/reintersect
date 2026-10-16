import type { CallSummary } from "@reintersect/calls";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { CALL_SUMMARY_SCHEMA_VERSION } from "@reintersect/calls";
import { PrismaService } from "@reintersect/database";
import {
  BRUNO_MEMBER_ID,
  createAllDbsLayer,
  REINTERSECT_ORG_ID,
  seedDecision,
} from "@reintersect/zero/test";
import { Effect } from "effect";
import { enqueueCallRecapReady } from "./calls";
import { enqueueDecisionEvents } from "./decisions";
import {
  paragraphDocument,
  rowsFor,
  seedCircle,
  seedConversation,
  seedEventInstall,
  textContent,
} from "./testFixtures";

const testLayer = createAllDbsLayer({ seed: true });

const SUMMARY: CallSummary = {
  schemaVersion: CALL_SUMMARY_SCHEMA_VERSION,
  headline: "Launch review",
  overview: { text: "Agreed to ship v2 on Thursday.", cites: ["s1"] },
  purposes: ["decide"],
  counterpart: null,
  nextSteps: [],
  topics: [],
};

const seedCall = Effect.fn("test.appEvents.seedCall")(function* (teamId: string, postId: string) {
  const db = yield* PrismaService;

  const id = createId();

  yield* db.call.create({
    data: {
      id,
      organizationId: REINTERSECT_ORG_ID,
      teamId,
      postId,
      createdById: BRUNO_MEMBER_ID,
      shareToken: `share-${id}`,
      roomName: `room-${id}`,
      status: "ended",
      endedAt: new Date("2026-10-04T12:40:00.000Z"),
    },
  });

  return id;
});

describe("decision and recap events", () => {
  it.effect("publishes the first decision and updates every later one with a rising version", () =>
    Effect.gen(function* () {
      const circle = yield* seedCircle({ visibility: "public" });
      const hidden = yield* seedCircle({ visibility: "private" });
      const install = yield* seedEventInstall({
        events: ["decision.published", "decision.updated"],
        scopes: ["decisions:read"],
      });
      const unscoped = yield* seedEventInstall({
        events: ["decision.published"],
        scopes: ["conversations:read"],
      });
      const post = yield* seedConversation({
        teamId: circle,
        content: paragraphDocument(textContent("Ship v2?")),
      });
      const hiddenPost = yield* seedConversation({
        teamId: hidden,
        content: paragraphDocument(textContent("Quietly")),
      });

      const first = yield* seedDecision({ postId: post, titleText: "Ship v2", summaryText: "Yes" });
      yield* enqueueDecisionEvents(first);
      const second = yield* seedDecision({ postId: post, titleText: "Ship v2 Friday" });
      yield* enqueueDecisionEvents(second);
      yield* enqueueDecisionEvents(
        yield* seedDecision({ postId: hiddenPost, titleText: "Hidden" }),
      );

      const rows = yield* rowsFor(install);

      expect(rows).toMatchObject([
        {
          type: "decision.published",
          payload: {
            decision: {
              id: first,
              conversationId: post,
              circleId: circle,
              title: "Ship v2",
              summary: "Yes",
              version: 1,
            },
          },
        },
        {
          type: "decision.updated",
          payload: { decision: { id: second, title: "Ship v2 Friday", version: 2 } },
        },
      ]);
      expect(yield* rowsFor(unscoped)).toEqual([]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("sends the recap overview with the transcript version and a headline fallback", () =>
    Effect.gen(function* () {
      const circle = yield* seedCircle({ visibility: "public" });
      const install = yield* seedEventInstall({
        events: ["call.recapReady"],
        scopes: ["calls:read"],
      });
      const post = yield* seedConversation({
        teamId: circle,
        content: paragraphDocument(textContent("Weekly sync")),
      });
      const callId = yield* seedCall(circle, post);

      yield* enqueueCallRecapReady({ callId, transcriptVersion: 3, summary: SUMMARY });

      const rows = yield* rowsFor(install);

      expect(rows).toMatchObject([
        {
          type: "call.recapReady",
          payload: {
            call: {
              id: callId,
              conversationId: post,
              circleId: circle,
              title: "Launch review",
              recap: "Agreed to ship v2 on Thursday.",
              version: 3,
              startedAt: null,
              endedAt: "2026-10-04T12:40:00.000Z",
            },
          },
        },
      ]);
      expect(rows[0]?.payload).toMatchObject({
        call: { url: expect.stringContaining(`/call/${callId}/summary`) },
      });
    }).pipe(Effect.provide(testLayer)),
  );
});
