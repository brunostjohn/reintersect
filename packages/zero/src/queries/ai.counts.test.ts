import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  FRENS_TEAM_ID,
  PrismaService,
} from "@reintersect/database";
import { asQueryInternals } from "@reintersect/database/zero/internals";
import { Array, Effect } from "effect";
import {
  at,
  brunoContext,
  createAllDbsLayer,
  fabiaContext,
  grantMemberShare,
  runZQL,
  seedConversation,
} from "#__test__/index";
import { AGENT_CONVERSATION_FILTER_COUNT_LIMIT, aiQueries } from "#queries/ai";
import { getAgentConversationsFilterCountQuery } from "#queries/index";

const filters = ["running", "failed", "sharedWithMe", "sharedByMe"] as const;

describe("ai.conversationFilterCount", () => {
  it("keeps badge queries bounded without list relations or activity sorting", () => {
    for (const filter of filters) {
      const { ast } = asQueryInternals(
        aiQueries.conversationFilterCount.fn({ args: { filter }, ctx: brunoContext }),
      );

      expect(ast.related ?? []).toEqual([]);
      expect(ast.orderBy ?? []).not.toContainEqual(["lastMessageAt", "desc"]);
      expect(ast.limit).toBe(AGENT_CONVERSATION_FILTER_COUNT_LIMIT);
      expect(getAgentConversationsFilterCountQuery(filter).query.queryName).toBe(
        "ai.conversationFilterCount",
      );
    }
  });

  it.effect(
    "matches list membership for every badge while preserving access and root filters",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const root = yield* seedConversation({ memberId: BRUNO_MEMBER_ID, lastMessageAt: at(0) });
        const shared = yield* seedConversation({
          memberId: BRUNO_MEMBER_ID,
          lastMessageAt: at(1),
          ongoingStreamId: "count-test-stream",
          hasError: true,
        });
        const circleShared = yield* seedConversation({
          memberId: BRUNO_MEMBER_ID,
          lastMessageAt: at(2),
        });
        const hidden = yield* Effect.forEach(
          [{ parentId: root }, { archivedAt: at(3) }, { deletedAt: at(3) }],
          (extra) =>
            seedConversation({ memberId: BRUNO_MEMBER_ID, lastMessageAt: at(3), ...extra }),
        );

        yield* Effect.forEach([shared, ...hidden], (conversationId) =>
          grantMemberShare({ conversationId, memberId: FABIA_MEMBER_ID }),
        );
        yield* db.sharedCircleToMemberAgentConversation.create({
          data: {
            id: createId(),
            conversationId: circleShared,
            teamId: FRENS_TEAM_ID,
            permission: "read",
            grantedById: BRUNO_MEMBER_ID,
          },
        });

        yield* Effect.forEach([brunoContext, fabiaContext], (ctx) =>
          Effect.forEach(filters, (filter) =>
            Effect.gen(function* () {
              const list = yield* runZQL(
                aiQueries.conversations.fn({
                  args: { filter, limit: 100, dir: "backward", start: null },
                  ctx,
                }),
              );
              const count = yield* runZQL(
                aiQueries.conversationFilterCount.fn({ args: { filter }, ctx }),
              );

              expect(count.map(({ id }) => id).sort()).toEqual(list.map(({ id }) => id).sort());
              expect(count.some(({ id }) => hidden.includes(id))).toBe(false);
              if (filter === "sharedByMe" && ctx.memberId === BRUNO_MEMBER_ID) {
                expect(count.map(({ id }) => id)).toEqual(
                  expect.arrayContaining([shared, circleShared]),
                );
                expect(count.map(({ id }) => id)).not.toContain(root);
              }
            }),
          ),
        );
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("caps badge results at the display threshold", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* db.memberAgentConversation.createMany({
        data: Array.makeBy(AGENT_CONVERSATION_FILTER_COUNT_LIMIT + 1, () => ({
          id: createId(),
          memberId: BRUNO_MEMBER_ID,
          organizationId: brunoContext.orgId,
          archivedAt: at(0),
          lastMessageAt: at(0),
        })),
      });
      const rows = yield* runZQL(
        aiQueries.conversationFilterCount.fn({ args: { filter: "archived" }, ctx: brunoContext }),
      );

      expect(rows).toHaveLength(AGENT_CONVERSATION_FILTER_COUNT_LIMIT);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );
});
