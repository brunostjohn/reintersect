import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  AUSTIN_MEMBER_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  FRENS_TEAM_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
  SANDBOX_ORG_ID,
} from "@reintersect/database";
import { Effect } from "effect";
import {
  at,
  brunoContext,
  createAllDbsLayer,
  fabiaContext,
  grantMemberShare,
  runZQL,
} from "#__test__/index";
import { aiQueries } from "#queries/ai";

interface SeedTitledConversationOptions {
  memberId: string;
  title: string;
  lastMessageAt: Date;
  parentId?: string;
  deletedAt?: Date;
}

const seedTitledConversation = Effect.fn("test.seedTitledConversation")(function* ({
  memberId,
  title,
  lastMessageAt,
  parentId,
  deletedAt,
}: SeedTitledConversationOptions) {
  const db = yield* PrismaService;
  const id = createId();

  yield* db.memberAgentConversation.create({
    data: {
      id,
      memberId,
      organizationId: REINTERSECT_ORG_ID,
      title,
      lastMessageAt,
      parentId,
      deletedAt,
    },
  });

  return id;
});

const searchConversationIds = (ctx: typeof brunoContext, search: string, limit?: number) =>
  runZQL(aiQueries.searchConversations.fn({ args: { search, limit }, ctx })).pipe(
    Effect.map((rows) => rows.map(({ id }) => id)),
  );

const layer = () => createAllDbsLayer({ seed: true });

describe("ai.searchConversations", () => {
  it.effect(
    "returns owned and shared top-level conversations newest first with the owner",
    Effect.fn(function* () {
      const db = yield* PrismaService;
      const ownedId = yield* seedTitledConversation({
        memberId: BRUNO_MEMBER_ID,
        title: "Zqx roadmap review",
        lastMessageAt: at(1),
      });
      const memberSharedId = yield* seedTitledConversation({
        memberId: AUSTIN_MEMBER_ID,
        title: "Austin ZQX pricing",
        lastMessageAt: at(2),
      });
      const circleSharedId = yield* seedTitledConversation({
        memberId: AUSTIN_MEMBER_ID,
        title: "Frens zqx retro",
        lastMessageAt: at(3),
      });
      const privateId = yield* seedTitledConversation({
        memberId: AUSTIN_MEMBER_ID,
        title: "Austin private zqx notes",
        lastMessageAt: at(4),
      });
      const deletedId = yield* seedTitledConversation({
        memberId: BRUNO_MEMBER_ID,
        title: "Deleted zqx chat",
        lastMessageAt: at(5),
        deletedAt: at(6),
      });
      const childId = yield* seedTitledConversation({
        memberId: BRUNO_MEMBER_ID,
        title: "Zqx subagent",
        lastMessageAt: at(7),
        parentId: ownedId,
      });

      yield* grantMemberShare({
        conversationId: memberSharedId,
        memberId: BRUNO_MEMBER_ID,
        permission: "read",
      });
      yield* db.sharedCircleToMemberAgentConversation.create({
        data: {
          id: createId(),
          conversationId: circleSharedId,
          teamId: FRENS_TEAM_ID,
          permission: "read",
          grantedById: AUSTIN_MEMBER_ID,
        },
      });

      const rows = yield* runZQL(
        aiQueries.searchConversations.fn({ args: { search: "zqx" }, ctx: brunoContext }),
      );
      const ids = rows.map(({ id }) => id);

      expect(ids).toEqual([circleSharedId, memberSharedId, ownedId]);
      expect(ids).not.toContain(privateId);
      expect(ids).not.toContain(deletedId);
      expect(ids).not.toContain(childId);
      expect(rows[0]?.member?.user?.firstName).toBe("Austin");
      expect(yield* searchConversationIds(fabiaContext, "zqx")).toHaveLength(0);
    }, Effect.provide(layer())),
  );

  it.effect(
    "hides conversations from another workspace membership",
    Effect.fn(function* () {
      const db = yield* PrismaService;
      const sandboxMember = yield* db.member.findFirstOrThrow({
        where: { organizationId: SANDBOX_ORG_ID, userId: BRUNO_USER_ID },
      });
      yield* seedTitledConversation({
        memberId: BRUNO_MEMBER_ID,
        title: "Zqv workspace scoped",
        lastMessageAt: at(1),
      });

      expect(
        yield* searchConversationIds(
          { memberId: sandboxMember.id, orgId: SANDBOX_ORG_ID, userId: BRUNO_USER_ID },
          "zqv",
        ),
      ).toHaveLength(0);
    }, Effect.provide(layer())),
  );

  it.effect(
    "escapes wildcards and honours the limit",
    Effect.fn(function* () {
      const underscoreId = yield* seedTitledConversation({
        memberId: FABIA_MEMBER_ID,
        title: "Zqw snake_case plan",
        lastMessageAt: at(1),
      });
      const lookalikeId = yield* seedTitledConversation({
        memberId: FABIA_MEMBER_ID,
        title: "Zqw snakeXcase plan",
        lastMessageAt: at(2),
      });

      expect(yield* searchConversationIds(fabiaContext, "snake_case")).toEqual([underscoreId]);
      expect(yield* searchConversationIds(fabiaContext, "zqw", 1)).toEqual([lookalikeId]);
    }, Effect.provide(layer())),
  );
});
