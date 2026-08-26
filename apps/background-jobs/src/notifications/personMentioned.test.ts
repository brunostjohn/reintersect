import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { Effect, Layer } from "effect";
import { vi } from "vitest";
import { resolveCommentMentionRecipients } from "#notifications/personMentionedInComment";
import { resolvePostMentionRecipients } from "#notifications/personMentionedInPost";

interface PrismaMockOptions {
  teamMemberId?: string;
}

const makePrismaLayer = ({ teamMemberId }: PrismaMockOptions = {}) => {
  const teamMemberFindFirst = vi.fn(() =>
    Effect.succeed(teamMemberId ? { memberId: teamMemberId } : null),
  );
  const layer = Layer.succeed(PrismaService, {
    teamMember: { findFirst: teamMemberFindFirst },
  } as never);
  return { layer, teamMemberFindFirst };
};

describe("mention notification recipients", () => {
  it.effect("ignores self mentions without querying the source", () => {
    const { layer, teamMemberFindFirst } = makePrismaLayer();
    return Effect.gen(function* () {
      expect(
        yield* resolvePostMentionRecipients({
          postId: "post-1",
          actorId: "member-1",
          mentionedMemberId: "member-1",
        }),
      ).toEqual([]);
      expect(teamMemberFindFirst).not.toHaveBeenCalled();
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
          disabled: false,
          member: {
            deactivated: false,
            user: {
              firstName: { not: null },
              lastName: { not: null },
            },
          },
          memberId: "member-2",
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
