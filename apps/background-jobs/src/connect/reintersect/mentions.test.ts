import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import {
  documentNode,
  paragraphNode,
  personMentionNode,
  textNode,
} from "@reintersect/tiptap/isomorphic";
import { getMentionedPersonIds } from "@reintersect/tiptap/isomorphic/contentHelpers";
import { AUSTIN_MEMBER_ID, BRUNO_MEMBER_ID } from "@reintersect/zero/test";
import { Effect } from "effect";
import {
  appendSourceReply,
  applyToGuest,
  createSourcePost,
  GUEST_MEMBER_ID,
  GUEST_PEER_ID,
  GUEST_TEAM_ID,
  guestMirrorOf,
  HOST_PEER_ID,
  HOST_TEAM_ID,
  minutesAgo,
  reintersectApplyLayer,
  scheduledJobs,
  seedConnectedCircles,
} from "#connect/reintersect/testFixtures";

const GUEST_EXTERNAL_ID = "mirror-guest-external";

const mentionDocument = documentNode([
  paragraphNode([personMentionNode(GUEST_EXTERNAL_ID, "Aaron")]),
]);

const seedMentions = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* seedConnectedCircles;
  yield* db.teamMember.create({
    data: { teamId: HOST_TEAM_ID, memberId: BRUNO_MEMBER_ID, role: "owner" },
  });
  yield* db.actor.create({
    data: {
      id: GUEST_EXTERNAL_ID,
      kind: "external",
      sourcePeerId: GUEST_PEER_ID,
      externalUserId: GUEST_MEMBER_ID,
      displayName: "Aaron",
    },
  });
  const source = yield* createSourcePost({ text: "Mention", createdAt: minutesAgo(5) });

  return source;
});

describe("Reintersect mirror mentions", () => {
  it.effect(
    "maps partner people to native mentions, local people to external actors, and schedules a ping",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const source = yield* seedMentions;
        yield* db.teamMessageBoardPost.update({
          where: { id: source.postId },
          data: {
            content: documentNode([
              paragraphNode([
                personMentionNode(GUEST_EXTERNAL_ID, "Aaron"),
                textNode(" and "),
                personMentionNode(BRUNO_MEMBER_ID, "Bruno"),
              ]),
            ]),
          },
        });
        yield* applyToGuest(source.postId, "insert");
        const mirror = yield* guestMirrorOf(source.postId);
        const post = yield* db.teamMessageBoardPost.findUniqueOrThrow({
          where: { id: mirror.replica.postId ?? "" },
        });
        const external = yield* db.actor.findUniqueOrThrow({
          where: {
            sourcePeerId_externalUserId: {
              sourcePeerId: HOST_PEER_ID,
              externalUserId: BRUNO_MEMBER_ID,
            },
          },
        });
        const jobs = yield* scheduledJobs;

        expect(getMentionedPersonIds(post.content)).toEqual([GUEST_MEMBER_ID, external.id]);
        expect(jobs).toEqual(
          expect.arrayContaining([
            expect.objectContaining({
              jobId: "create-ai-summary-and-notify",
              payload: expect.objectContaining({
                postId: post.id,
                mentionedMemberIds: [GUEST_MEMBER_ID],
              }),
            }),
          ]),
        );

        const reply = yield* appendSourceReply({
          postId: source.postId,
          text: "Reply",
          createdAt: minutesAgo(1),
        });
        yield* db.teamMessageBoardPostComment.update({
          where: { id: reply.commentId },
          data: { content: mentionDocument },
        });
        yield* applyToGuest(reply.commentId, "insert");
        const replyMirror = yield* guestMirrorOf(reply.commentId);
        const comment = yield* db.teamMessageBoardPostComment.findUniqueOrThrow({
          where: { id: replyMirror.replica.commentId ?? "" },
        });
        const replyJobs = yield* scheduledJobs;

        expect(getMentionedPersonIds(comment.content)).toEqual([GUEST_MEMBER_ID]);
        expect(replyJobs).toEqual(
          expect.arrayContaining([
            expect.objectContaining({
              jobId: "create-comment-notifications",
              payload: expect.objectContaining({
                commentId: comment.id,
                mentionedMemberIds: [GUEST_MEMBER_ID],
              }),
            }),
          ]),
        );
      }).pipe(Effect.provide(reintersectApplyLayer)),
  );

  it.effect("keeps a paused peer's participants mentionable while it can receive delivery", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const source = yield* seedMentions;
      yield* db.teamConnectionPeer.update({
        where: { id: GUEST_PEER_ID },
        data: { status: "paused" },
      });
      yield* db.teamMessageBoardPost.update({
        where: { id: source.postId },
        data: { content: mentionDocument },
      });
      yield* applyToGuest(source.postId, "insert");
      const mirror = yield* guestMirrorOf(source.postId);
      const post = yield* db.teamMessageBoardPost.findUniqueOrThrow({
        where: { id: mirror.replica.postId ?? "" },
      });
      const jobs = yield* scheduledJobs;

      expect(getMentionedPersonIds(post.content)).toEqual([GUEST_MEMBER_ID]);
      expect(jobs).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            jobId: "create-ai-summary-and-notify",
            payload: expect.objectContaining({
              postId: post.id,
              mentionedMemberIds: [GUEST_MEMBER_ID],
            }),
          }),
        ]),
      );
    }).pipe(Effect.provide(reintersectApplyLayer)),
  );

  it.effect("keeps unknown and disabled participant mentions as text without notifying", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const source = yield* seedMentions;
      yield* db.teamMember.updateMany({
        where: { teamId: GUEST_TEAM_ID, memberId: GUEST_MEMBER_ID },
        data: { disabled: true },
      });
      yield* db.teamMessageBoardPost.update({
        where: { id: source.postId },
        data: {
          content: documentNode([
            paragraphNode([
              personMentionNode(GUEST_EXTERNAL_ID, "Aaron"),
              personMentionNode("unknown-person", "Unknown"),
              personMentionNode(AUSTIN_MEMBER_ID, "Austin"),
            ]),
          ]),
        },
      });
      yield* applyToGuest(source.postId, "insert");
      const mirror = yield* guestMirrorOf(source.postId);
      const post = yield* db.teamMessageBoardPost.findUniqueOrThrow({
        where: { id: mirror.replica.postId ?? "" },
      });

      expect(getMentionedPersonIds(post.content)).toEqual([]);
      expect(post.content).toEqual(
        documentNode([
          paragraphNode([textNode("@Aaron"), textNode("@Unknown"), textNode("@Austin")]),
        ]),
      );
    }).pipe(Effect.provide(reintersectApplyLayer)),
  );
});
