import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { Effect, Layer } from "effect";
import { vi } from "vitest";
import { resolveCommentMentionRecipients } from "@/notifications/personMentionedInComment";
import { resolveMessageMentionRecipients } from "@/notifications/personMentionedInMessage";
import { resolvePostMentionRecipients } from "@/notifications/personMentionedInPost";

interface PrismaMockOptions {
  messageRecipientId?: string;
  teamMemberId?: string;
}

const makePrismaLayer = ({ messageRecipientId, teamMemberId }: PrismaMockOptions = {}) => {
  const memberChatMessageFindFirst = vi.fn(() =>
    Effect.succeed(messageRecipientId ? { toMemberId: messageRecipientId } : null),
  );
  const teamMemberFindFirst = vi.fn(() =>
    Effect.succeed(teamMemberId ? { memberId: teamMemberId } : null),
  );
  const layer = Layer.succeed(PrismaService, {
    memberChatMessage: { findFirst: memberChatMessageFindFirst },
    teamMember: { findFirst: teamMemberFindFirst },
  } as never);
  return { layer, memberChatMessageFindFirst, teamMemberFindFirst };
};

describe("mention notification recipients", () => {
  it.effect("ignores self mentions without querying the source", () => {
    const { layer, memberChatMessageFindFirst, teamMemberFindFirst } = makePrismaLayer();
    return Effect.gen(function* () {
      expect(
        yield* resolvePostMentionRecipients({
          postId: "post-1",
          actorId: "member-1",
          mentionedMemberId: "member-1",
        }),
      ).toEqual([]);
      expect(memberChatMessageFindFirst).not.toHaveBeenCalled();
      expect(teamMemberFindFirst).not.toHaveBeenCalled();
    }).pipe(Effect.provide(layer));
  });

  it.effect("only delivers message mentions to the active message recipient", () => {
    const { layer, memberChatMessageFindFirst } = makePrismaLayer({
      messageRecipientId: "member-2",
    });
    return Effect.gen(function* () {
      expect(
        yield* resolveMessageMentionRecipients({
          messageId: "message-1",
          actorId: "member-1",
          mentionedMemberId: "member-2",
        }),
      ).toEqual(["member-2"]);
      expect(memberChatMessageFindFirst).toHaveBeenCalledWith({
        where: {
          id: "message-1",
          fromMemberId: "member-1",
          toMemberId: "member-2",
          toMember: { deactivated: false },
        },
        select: { toMemberId: true },
      });
    }).pipe(Effect.provide(layer));
  });

  it.effect("drops message mentions for non-participants", () => {
    const { layer } = makePrismaLayer();
    return Effect.gen(function* () {
      expect(
        yield* resolveMessageMentionRecipients({
          messageId: "message-1",
          actorId: "member-1",
          mentionedMemberId: "member-3",
        }),
      ).toEqual([]);
    }).pipe(Effect.provide(layer));
  });

  it.effect("requires active circle access and matching source author", () => {
    const { layer, teamMemberFindFirst } = makePrismaLayer({ teamMemberId: "member-2" });
    return Effect.gen(function* () {
      expect(
        yield* resolveCommentMentionRecipients({
          commentId: "comment-1",
          actorId: "member-1",
          mentionedMemberId: "member-2",
        }),
      ).toEqual(["member-2"]);
      expect(teamMemberFindFirst).toHaveBeenCalledWith({
        where: {
          memberId: "member-2",
          disabled: false,
          member: { deactivated: false },
          team: {
            posts: {
              some: { comments: { some: { id: "comment-1", authorId: "member-1" } } },
            },
          },
        },
        select: { memberId: true },
      });
    }).pipe(Effect.provide(layer));
  });
});
