import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { CurrentUser } from "@reintersect/effect/services";
import { Effect, Layer } from "effect";
import { vi } from "vitest";
import { loadMemberFavourites } from "./memberFavourites";

const CURRENT_USER = { memberId: "member-me", orgId: "org-1", userId: "user-1" };

const favouriteRows = [
  { teamId: null, personId: "member-austin", memberAgentConversationId: null },
  { teamId: "team-all-hands", personId: null, memberAgentConversationId: null },
  { teamId: null, personId: null, memberAgentConversationId: "conversation-ship" },
  { teamId: "team-left", personId: null, memberAgentConversationId: null },
  { teamId: null, personId: null, memberAgentConversationId: "conversation-untitled" },
];

const makeLayer = () => {
  const teamFindMany = vi.fn(() => Effect.succeed([{ id: "team-all-hands", name: "All Hands" }]));
  const memberFindMany = vi.fn(() =>
    Effect.succeed([
      {
        id: "member-austin",
        user: { name: null, firstName: "Austin", lastName: "Powers" },
      },
    ]),
  );
  const conversationFindMany = vi.fn(() =>
    Effect.succeed([
      { id: "conversation-ship", title: "Ship the thing" },
      { id: "conversation-untitled", title: null },
    ]),
  );
  const prisma = Layer.succeed(PrismaService, {
    memberFavourite: { findMany: vi.fn(() => Effect.succeed(favouriteRows)) },
    team: { findMany: teamFindMany },
    member: { findMany: memberFindMany },
    memberAgentConversation: { findMany: conversationFindMany },
  } as never);

  return {
    layer: Layer.merge(prisma, Layer.succeed(CurrentUser, CURRENT_USER)),
    teamFindMany,
    memberFindMany,
    conversationFindMany,
  };
};

describe("loadMemberFavourites", () => {
  it.effect("keeps the owner's order and drops targets that no longer resolve", () =>
    Effect.gen(function* () {
      const { layer, teamFindMany, conversationFindMany } = makeLayer();

      const favourites = yield* loadMemberFavourites().pipe(Effect.provide(layer));

      expect(favourites).toStrictEqual({
        circles: ["All Hands"],
        people: ["Austin Powers"],
        conversations: ["Ship the thing"],
      });
      expect(teamFindMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            id: { in: ["team-all-hands", "team-left"] },
            orgId: CURRENT_USER.orgId,
          }),
        }),
      );
      expect(conversationFindMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            id: { in: ["conversation-ship", "conversation-untitled"] },
            deletedAt: null,
            parentId: null,
          }),
        }),
      );
    }),
  );
});
