import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { Effect, Layer } from "effect";
import {
  resolveNewPostRecipients,
  resolvePostReplyRecipients,
  resolvePostSubReplyRecipients,
} from "#notifications/postNotificationRecipients";

const ACTOR_ID = "actor";
const MENTIONED_MEMBER_ID = "mentioned";
const OTHER_MEMBER_ID = "other";

const PrismaLayer = Layer.succeed(PrismaService, {
  teamMember: {
    findMany: () =>
      Effect.succeed([
        { memberId: ACTOR_ID },
        { memberId: MENTIONED_MEMBER_ID },
        { memberId: OTHER_MEMBER_ID },
      ]),
  },
  teamMessageBoardPostSubscriber: {
    findMany: () =>
      Effect.succeed([
        { teamMember: { memberId: ACTOR_ID } },
        { teamMember: { memberId: MENTIONED_MEMBER_ID } },
        { teamMember: { memberId: OTHER_MEMBER_ID } },
      ]),
  },
  teamMessageBoardPostCommentThreadSubscriber: {
    findMany: () =>
      Effect.succeed([
        { teamMember: { memberId: ACTOR_ID } },
        { teamMember: { memberId: MENTIONED_MEMBER_ID } },
        { teamMember: { memberId: OTHER_MEMBER_ID } },
      ]),
  },
} as never);

describe("generic post notification recipients", () => {
  it.effect("lets a mention supersede each generic notification path", () =>
    Effect.gen(function* () {
      const options = {
        actorId: ACTOR_ID,
        excludedMemberIds: [MENTIONED_MEMBER_ID],
        replyId: "reply-1",
      };

      expect(
        yield* resolveNewPostRecipients({
          actorId: ACTOR_ID,
          excludedMemberIds: [MENTIONED_MEMBER_ID],
          postId: "post-1",
        }),
      ).toEqual([OTHER_MEMBER_ID]);
      expect(yield* resolvePostReplyRecipients(options)).toEqual([OTHER_MEMBER_ID]);
      expect(
        yield* resolvePostSubReplyRecipients({ ...options, repliesToId: "parent-reply-1" }),
      ).toEqual([OTHER_MEMBER_ID]);
    }).pipe(Effect.provide(PrismaLayer)),
  );

  it.effect("uses the immutable creation-time mention set", () =>
    Effect.gen(function* () {
      expect(
        yield* resolveNewPostRecipients({
          actorId: ACTOR_ID,
          excludedMemberIds: [],
          postId: "post-1",
        }),
      ).toEqual([MENTIONED_MEMBER_ID, OTHER_MEMBER_ID]);
    }).pipe(Effect.provide(PrismaLayer)),
  );
});
