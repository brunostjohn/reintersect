import type { PublicLinkKind, PublicLinkShape } from "@reintersect/effect/types";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  ALL_HANDS_DISCUSSION_POST_ID,
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  FRENS_TEAM_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
  testPostId,
} from "@reintersect/database";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { Effect } from "effect";
import { at, BRUNO_CTX, createAllDbsLayer, FABIA_CTX, runZQL } from "#__test__/index";
import { publicLinkQueries } from "#queries/publicLinks";

const settledToken = () => createId().padEnd(43, "x");

interface SeedMessageOptions {
  readonly teamId: string;
  readonly postId?: string;
}

const seedMessage = Effect.fn("test.seedChatMessage")(function* ({
  teamId,
  postId,
}: SeedMessageOptions) {
  const db = yield* PrismaService;
  const id = createId();

  yield* db.teamMessageBoardPostComment.create({
    data: {
      id,
      teamId,
      postId,
      authorId: BRUNO_MEMBER_ID,
      content: textDocument("Shipping Thursday works."),
      filing: postId === undefined ? "pending" : "explicit",
    },
  });

  return id;
});

interface SeedLinkOptions {
  readonly kind: PublicLinkKind;
  readonly teamId: string;
  readonly postId?: string;
  readonly messageId?: string;
  readonly shape?: PublicLinkShape;
  readonly token?: string;
}

const seedLink = Effect.fn("test.seedChatPublicLink")(function* (options: SeedLinkOptions) {
  const db = yield* PrismaService;
  const id = createId();

  yield* db.publicLink.create({
    data: {
      id,
      organizationId: REINTERSECT_ORG_ID,
      token: settledToken(),
      title: `Link ${id}`,
      createdById: BRUNO_MEMBER_ID,
      createdAt: at(1),
      snapshotAt: at(1),
      ...options,
    },
  });

  return id;
});

describe("publicLinks.forSource for chat links", () => {
  it.effect(
    "returns a message link and a conversation link to circle members only",
    Effect.fn(
      function* () {
        const messageId = yield* seedMessage({ teamId: ALL_HANDS_TEAM_ID });
        const hiddenMessageId = yield* seedMessage({ teamId: FRENS_TEAM_ID });
        const messageLinkId = yield* seedLink({
          kind: "chatMessage",
          teamId: ALL_HANDS_TEAM_ID,
          messageId,
        });
        const conversationLinkId = yield* seedLink({
          kind: "chatConversation",
          teamId: ALL_HANDS_TEAM_ID,
          postId: ALL_HANDS_DISCUSSION_POST_ID,
          shape: "outcome",
        });
        yield* seedLink({
          kind: "post",
          teamId: ALL_HANDS_TEAM_ID,
          postId: ALL_HANDS_DISCUSSION_POST_ID,
        });
        yield* seedLink({ kind: "chatMessage", teamId: FRENS_TEAM_ID, messageId: hiddenMessageId });

        const forMessage = (sourceId: string, ctx: typeof BRUNO_CTX) =>
          runZQL(publicLinkQueries.forSource.fn({ args: { kind: "chatMessage", sourceId }, ctx }));
        const message = yield* forMessage(messageId, FABIA_CTX);
        const outsideCircle = yield* forMessage(hiddenMessageId, FABIA_CTX);
        const insideCircle = yield* forMessage(hiddenMessageId, BRUNO_CTX);
        const conversation = yield* runZQL(
          publicLinkQueries.forSource.fn({
            args: { kind: "chatConversation", sourceId: ALL_HANDS_DISCUSSION_POST_ID },
            ctx: FABIA_CTX,
          }),
        );

        expect(message?.id).toBe(messageLinkId);
        expect(message?.messageId).toBe(messageId);
        expect(outsideCircle).toBeUndefined();
        expect(insideCircle?.messageId).toBe(hiddenMessageId);
        expect(conversation).toMatchObject({ id: conversationLinkId, shape: "outcome" });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("publicLinks.circleLinks", () => {
  it.effect(
    "lists a circle's message, conversation and earlier post links, never decisions or other circles",
    Effect.fn(
      function* () {
        const messageId = yield* seedMessage({ teamId: ALL_HANDS_TEAM_ID });
        const elsewhere = yield* seedMessage({ teamId: FRENS_TEAM_ID });
        const expected = [
          yield* seedLink({ kind: "chatMessage", teamId: ALL_HANDS_TEAM_ID, messageId }),
          yield* seedLink({
            kind: "chatConversation",
            teamId: ALL_HANDS_TEAM_ID,
            postId: ALL_HANDS_DISCUSSION_POST_ID,
          }),
          yield* seedLink({
            kind: "post",
            teamId: ALL_HANDS_TEAM_ID,
            postId: ALL_HANDS_DISCUSSION_POST_ID,
          }),
        ];
        yield* seedLink({
          kind: "decision",
          teamId: ALL_HANDS_TEAM_ID,
          postId: ALL_HANDS_DISCUSSION_POST_ID,
        });
        yield* seedLink({ kind: "chatMessage", teamId: FRENS_TEAM_ID, messageId: elsewhere });
        yield* seedLink({ kind: "post", teamId: FRENS_TEAM_ID, postId: testPostId(0) });

        const circle = (teamId: string, ctx: typeof BRUNO_CTX) =>
          runZQL(publicLinkQueries.circleLinks.fn({ args: { teamId }, ctx }));
        const allHands = yield* circle(ALL_HANDS_TEAM_ID, FABIA_CTX);
        const frensAsOutsider = yield* circle(FRENS_TEAM_ID, FABIA_CTX);
        const frensAsMember = yield* circle(FRENS_TEAM_ID, BRUNO_CTX);

        expect(new Set(allHands.map(({ id }) => id))).toStrictEqual(new Set(expected));
        expect(frensAsOutsider).toStrictEqual([]);
        expect(frensAsMember).toHaveLength(2);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("publicLinks.circleRole", () => {
  it.effect(
    "answers the viewer's own role in a circle they belong to, and nothing elsewhere",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        yield* db.teamMember.updateMany({
          where: { teamId: ALL_HANDS_TEAM_ID, memberId: FABIA_MEMBER_ID },
          data: { role: "admin" },
        });

        const role = (teamId: string) =>
          runZQL(publicLinkQueries.circleRole.fn({ args: { teamId }, ctx: FABIA_CTX }));

        expect(yield* role(ALL_HANDS_TEAM_ID)).toMatchObject({
          memberId: FABIA_MEMBER_ID,
          role: "admin",
        });
        expect(yield* role(FRENS_TEAM_ID)).toBeUndefined();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});
