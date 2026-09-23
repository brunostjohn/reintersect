import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { BRUNO_MEMBER_ID, FABIA_MEMBER_ID, PrismaService } from "@reintersect/database";
import { Effect } from "effect";
import {
  at,
  brunoContext,
  createAllDbsLayer,
  fabiaContext,
  grantMemberShare,
  runZQL,
  seedConversation,
} from "#__test__/index";
import { panelTabQueries } from "#queries/panelTabs";

interface SeedTabOptions {
  memberId: string;
  conversationId: string;
  position: string;
}

const seedTab = Effect.fn("test.seedTab")(function* ({
  memberId,
  conversationId,
  position,
}: SeedTabOptions) {
  const db = yield* PrismaService;
  const id = createId();

  yield* db.memberAgentConversationPanelTab.create({
    data: {
      id,
      memberId,
      conversationId,
      kind: "terminal",
      title: `Terminal ${position}`,
      position,
    },
  });

  return id;
});

const tabsFor = (conversationId: string, ctx: typeof brunoContext) =>
  runZQL(panelTabQueries.forConversation.fn({ args: { conversationId }, ctx })).pipe(
    Effect.map((rows) => rows.map(({ id }) => id)),
  );

describe("panelTabs.forConversation", () => {
  it.effect(
    "returns only the caller's tabs for that conversation in position order",
    () =>
      Effect.gen(function* () {
        const conversationId = yield* seedConversation({
          memberId: BRUNO_MEMBER_ID,
          lastMessageAt: at(0),
        });
        const otherConversationId = yield* seedConversation({
          memberId: BRUNO_MEMBER_ID,
          lastMessageAt: at(1),
        });
        const second = yield* seedTab({
          memberId: BRUNO_MEMBER_ID,
          conversationId,
          position: "a1",
        });
        const first = yield* seedTab({ memberId: BRUNO_MEMBER_ID, conversationId, position: "a0" });

        yield* seedTab({
          memberId: BRUNO_MEMBER_ID,
          conversationId: otherConversationId,
          position: "a0",
        });
        yield* grantMemberShare({ conversationId, memberId: FABIA_MEMBER_ID });
        yield* seedTab({ memberId: FABIA_MEMBER_ID, conversationId, position: "a0" });

        expect(yield* tabsFor(conversationId, brunoContext)).toStrictEqual([first, second]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "shows a share grantee their own tabs and never the owner's",
    () =>
      Effect.gen(function* () {
        const conversationId = yield* seedConversation({
          memberId: BRUNO_MEMBER_ID,
          lastMessageAt: at(0),
        });

        yield* seedTab({ memberId: BRUNO_MEMBER_ID, conversationId, position: "a0" });
        yield* grantMemberShare({ conversationId, memberId: FABIA_MEMBER_ID, permission: "read" });

        const fabiaTab = yield* seedTab({
          memberId: FABIA_MEMBER_ID,
          conversationId,
          position: "a0",
        });

        expect(yield* tabsFor(conversationId, fabiaContext)).toStrictEqual([fabiaTab]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "returns nothing once the conversation is no longer accessible",
    () =>
      Effect.gen(function* () {
        const unsharedId = yield* seedConversation({
          memberId: BRUNO_MEMBER_ID,
          lastMessageAt: at(0),
        });
        const deletedId = yield* seedConversation({
          memberId: BRUNO_MEMBER_ID,
          lastMessageAt: at(1),
          deletedAt: at(2),
        });

        yield* seedTab({ memberId: FABIA_MEMBER_ID, conversationId: unsharedId, position: "a0" });
        yield* seedTab({ memberId: BRUNO_MEMBER_ID, conversationId: deletedId, position: "a0" });

        expect(yield* tabsFor(unsharedId, fabiaContext)).toStrictEqual([]);
        expect(yield* tabsFor(deletedId, brunoContext)).toStrictEqual([]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});
