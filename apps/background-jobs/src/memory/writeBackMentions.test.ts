import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { connectorResourceRefDetails, getChatMessagePermalink } from "@reintersect/effect/schema";
import { appUrl } from "@reintersect/effect/utils";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  createAllDbsLayer,
  FRENS_TEAM_ID,
  REINTERSECT_ORG_ID,
} from "@reintersect/zero/test";
import { Effect } from "effect";
import { writeBackMentions } from "#memory/writeBackMentions";

const TEST_TIMEOUT = { timeout: 60_000 };

const PULL_REQUEST = {
  provider: "Github",
  externalRef: "github:pr:reintersect/reintersect#12",
  url: "https://github.com/reintersect/reintersect/pull/12",
} as const;

interface SeedShareOptions {
  readonly messageId: string;
  readonly teamId: string;
  readonly minutes: number;
}

const SHARED_AT = Date.UTC(2026, 9, 12, 9, 0);

const seedRecord = Effect.fn("test.seedRecord")(function* () {
  const db = yield* PrismaService;

  yield* db.connectorResource.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      provider: PULL_REQUEST.provider,
      externalRef: PULL_REQUEST.externalRef,
      url: PULL_REQUEST.url,
      title: "Cap the memory window",
      description: "",
      details: connectorResourceRefDetails(PULL_REQUEST),
    },
  });
});

const seedUnfiledShare = Effect.fn("test.seedUnfiledShare")(function* ({
  messageId,
  teamId,
  minutes,
}: SeedShareOptions) {
  const db = yield* PrismaService;

  const createdAt = new Date(SHARED_AT + minutes * 60_000);

  yield* db.teamMessageBoardPostComment.create({
    data: {
      id: messageId,
      teamId,
      postId: null,
      filing: "pending",
      authorId: BRUNO_MEMBER_ID,
      content: { type: "doc", content: [] },
      createdAt,
    },
  });
  yield* db.referenceOccurrence.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      provider: PULL_REQUEST.provider,
      externalRef: PULL_REQUEST.externalRef,
      sourceKind: "reply",
      sourceId: messageId,
      replyId: messageId,
      teamId,
      authorMemberId: BRUNO_MEMBER_ID,
      form: "chip",
      position: 0,
      createdAt,
    },
  });
});

describe("writeBackMentions", () => {
  it.effect(
    "names the chat of each linked circle where an unfiled message shares the reference, once",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedRecord();
        yield* seedUnfiledShare({
          messageId: "first-share",
          teamId: ALL_HANDS_TEAM_ID,
          minutes: 1,
        });
        yield* seedUnfiledShare({
          messageId: "later-share",
          teamId: ALL_HANDS_TEAM_ID,
          minutes: 5,
        });
        yield* seedUnfiledShare({ messageId: "unlinked", teamId: FRENS_TEAM_ID, minutes: 2 });

        const circle = yield* db.team.findUniqueOrThrow({
          where: { id: ALL_HANDS_TEAM_ID },
          select: { name: true, slug: true },
        });
        const mentions = yield* writeBackMentions({
          externalRef: PULL_REQUEST.externalRef,
          linkedTeamIds: [ALL_HANDS_TEAM_ID],
          organizationId: REINTERSECT_ORG_ID,
        });

        expect(mentions).toStrictEqual([
          {
            postId: null,
            title: `${circle.name} chat`,
            url: getChatMessagePermalink({
              origin: appUrl,
              teamSlug: circle.slug,
              messageId: "first-share",
            }),
          },
        ]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    TEST_TIMEOUT,
  );

  it.effect(
    "drops the chat line once the share's message is filed",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedRecord();
        yield* seedUnfiledShare({
          messageId: "filed-share",
          teamId: ALL_HANDS_TEAM_ID,
          minutes: 1,
        });
        yield* db.teamMessageBoardPost.create({
          data: {
            id: "filed-share-post",
            teamId: ALL_HANDS_TEAM_ID,
            authorId: BRUNO_MEMBER_ID,
            title: { type: "doc", content: [] },
            content: { type: "doc", content: [] },
          },
        });
        yield* db.referenceOccurrence.updateMany({
          where: { replyId: "filed-share" },
          data: { postId: "filed-share-post" },
        });

        expect(
          yield* writeBackMentions({
            externalRef: PULL_REQUEST.externalRef,
            linkedTeamIds: [ALL_HANDS_TEAM_ID],
            organizationId: REINTERSECT_ORG_ID,
          }),
        ).toStrictEqual([]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    TEST_TIMEOUT,
  );
});
