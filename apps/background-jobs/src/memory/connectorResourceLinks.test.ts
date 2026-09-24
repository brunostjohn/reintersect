import type { ConnectorComment, ConnectorMemoryEvent } from "@reintersect/effect/schema";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { getConversationPermalink } from "@reintersect/effect/schema";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  createAllDbsLayer,
  emptyContent,
  REINTERSECT_ORG_ID,
} from "@reintersect/zero/test";
import { Effect, Layer } from "effect";
import { syncConnectorResources } from "#memory/connectorResources";
import { ConnectorSchedulerLive } from "#memory/connectorScheduler";
import { BackgroundJobsTestLayer } from "#testFixtures/backgroundJobs";
import { linearIssueEvent } from "#testFixtures/connectorEvents";

const ORIGIN = "https://app.reintersect.com";
const POST_ID = "connector-links-post";
const ISSUE_REF = "linear:issue:ABC-123";
const WRITE_BACK_COMMENT_ID = "2f463479-047b-43f4-88e8-b2311a5d0b67";

const conversationLink = getConversationPermalink({
  origin: ORIGIN,
  postId: POST_ID,
  teamSlug: "all-hands",
});

const testLayer = Layer.mergeAll(
  createAllDbsLayer({ seed: true }),
  ConnectorSchedulerLive.pipe(Layer.provideMerge(BackgroundJobsTestLayer)),
);

const seedPost = Effect.fn("test.seedPost")(function* () {
  const db = yield* PrismaService;

  yield* db.teamMessageBoardPost.create({
    data: {
      id: POST_ID,
      teamId: ALL_HANDS_TEAM_ID,
      authorId: BRUNO_MEMBER_ID,
      title: emptyContent,
      content: emptyContent,
    },
  });
});

const seedWriteBack = Effect.fn("test.seedWriteBack")(function* () {
  const db = yield* PrismaService;

  yield* db.connectorWriteBack.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      provider: "Linear",
      externalRef: ISSUE_REF,
      commentId: WRITE_BACK_COMMENT_ID,
      contentHash: "hash",
    },
  });
});

const comment = (fields: Partial<ConnectorComment>): ConnectorComment => ({
  author: { email: "fabia@reintersect.com" },
  body: `Settled in ${conversationLink}`,
  createdAt: "2026-09-22T09:54:00.000Z",
  links: [conversationLink],
  ...fields,
});

const commentedIssue = (...comments: ReadonlyArray<ConnectorComment>): ConnectorMemoryEvent => ({
  ...linearIssueEvent,
  eventId: "comment:test",
  action: "commented",
  comments,
  reintersectLinks: [conversationLink],
  bodyLinks: [],
});

const boundPostIds = Effect.fn("test.boundPostIds")(function* () {
  const db = yield* PrismaService;

  const rows = yield* db.postResource.findMany({
    select: { boundBy: true, postId: true },
    orderBy: { postId: "asc" },
  });

  return rows;
});

const sync = (event: ConnectorMemoryEvent) =>
  syncConnectorResources({ event, organizationId: REINTERSECT_ORG_ID });

describe("syncConnectorResources bindings", () => {
  it.effect("binds a link a person left in a comment", () =>
    Effect.gen(function* () {
      yield* seedPost();
      yield* sync(commentedIssue(comment({ id: "human-comment" })));

      expect(yield* boundPostIds()).toStrictEqual([{ boundBy: "tool", postId: POST_ID }]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("never binds a link a bot left, whichever Reintersect stage wrote it", () =>
    Effect.gen(function* () {
      yield* seedPost();
      yield* sync(
        commentedIssue(comment({ bot: true, botName: "Reintersect", id: "prod-comment" })),
      );

      expect(yield* boundPostIds()).toStrictEqual([]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("never binds a link from the comment this stack maintains", () =>
    Effect.gen(function* () {
      yield* seedPost();
      yield* seedWriteBack();
      yield* sync(commentedIssue(comment({ id: WRITE_BACK_COMMENT_ID })));

      expect(yield* boundPostIds()).toStrictEqual([]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("never binds anything an archived item carries", () =>
    Effect.gen(function* () {
      yield* seedPost();
      yield* sync({
        ...commentedIssue(comment({ id: "human-comment" })),
        archived: true,
      });

      expect(yield* boundPostIds()).toStrictEqual([]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("keeps a body link that a bot comment repeats", () =>
    Effect.gen(function* () {
      yield* seedPost();
      yield* sync({
        ...commentedIssue(comment({ bot: true, botName: "reintersect-dev[bot]", id: "bot" })),
        bodyLinks: [conversationLink],
      });

      expect(yield* boundPostIds()).toStrictEqual([{ boundBy: "tool", postId: POST_ID }]);
    }).pipe(Effect.provide(testLayer)),
  );
});
