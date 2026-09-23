import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { BRUNO_MEMBER_ID, FABIA_MEMBER_ID, PrismaService } from "@reintersect/database";
import { Array, Effect, Exit } from "effect";
import {
  at,
  brunoContext,
  createAllDbsLayer,
  fabiaContext,
  grantMemberShare,
  runMutator,
  seedConversation,
} from "#__test__/index";
import { NotAllowedException } from "#effect/errors";
import { PANEL_TAB_LIMIT, panelTabClientMutators } from "#mutations/panelTab";

interface AddTabOptions {
  conversationId: string;
  ctx?: typeof brunoContext;
  id?: string;
  position?: string;
}

const addTab = ({
  conversationId,
  ctx = brunoContext,
  id = createId(),
  position = "a0",
}: AddTabOptions) =>
  runMutator(panelTabClientMutators.add, {
    args: { id, conversationId, kind: "terminal", title: "  Terminal  ", position },
    ctx,
  }).pipe(Effect.exit);

const tabsOf = (memberId: string, conversationId: string) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    return yield* db.memberAgentConversationPanelTab.findMany({
      where: { memberId, conversationId },
      orderBy: [{ position: "asc" }, { id: "asc" }],
    });
  });

const brunoConversation = seedConversation({ memberId: BRUNO_MEMBER_ID, lastMessageAt: at(0) });

describe("[zero.client] panelTab.add", () => {
  it.effect(
    "appends trimmed terminal tabs and ignores a replayed id",
    () =>
      Effect.gen(function* () {
        const conversationId = yield* brunoConversation;
        const id = createId();

        expect(yield* addTab({ conversationId, id, position: "zz" })).toStrictEqual(
          Exit.succeed(undefined),
        );
        expect(yield* addTab({ conversationId, id, position: "zz" })).toStrictEqual(
          Exit.succeed(undefined),
        );
        expect(yield* addTab({ conversationId, position: "a0" })).toStrictEqual(
          Exit.succeed(undefined),
        );

        const tabs = yield* tabsOf(BRUNO_MEMBER_ID, conversationId);

        expect(tabs.map((tab) => tab.id)[0]).toBe(id);
        expect(tabs).toHaveLength(2);
        expect(tabs.map(({ title }) => title)).toStrictEqual(["Terminal", "Terminal"]);
        expect((tabs[0]?.position ?? "") < (tabs[1]?.position ?? "")).toBe(true);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "rejects callers who cannot write to the conversation",
    () =>
      Effect.gen(function* () {
        const conversationId = yield* brunoConversation;
        const notAllowed = Exit.fail(
          new NotAllowedException({ message: "You can't add tabs to this conversation." }),
        );

        expect(yield* addTab({ conversationId, ctx: fabiaContext })).toStrictEqual(notAllowed);

        yield* grantMemberShare({ conversationId, memberId: FABIA_MEMBER_ID, permission: "read" });

        expect(yield* addTab({ conversationId, ctx: fabiaContext })).toStrictEqual(notAllowed);
        expect(yield* tabsOf(FABIA_MEMBER_ID, conversationId)).toStrictEqual([]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "lets a read-write grantee add their own tabs",
    () =>
      Effect.gen(function* () {
        const conversationId = yield* brunoConversation;

        yield* grantMemberShare({ conversationId, memberId: FABIA_MEMBER_ID });

        expect(yield* addTab({ conversationId, ctx: fabiaContext })).toStrictEqual(
          Exit.succeed(undefined),
        );
        expect(yield* tabsOf(FABIA_MEMBER_ID, conversationId)).toHaveLength(1);
        expect(yield* tabsOf(BRUNO_MEMBER_ID, conversationId)).toStrictEqual([]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    `stops at ${PANEL_TAB_LIMIT} tabs per member and conversation`,
    () =>
      Effect.gen(function* () {
        const conversationId = yield* brunoConversation;

        yield* Effect.forEach(Array.range(1, PANEL_TAB_LIMIT), () => addTab({ conversationId }), {
          discard: true,
        });

        expect(yield* addTab({ conversationId })).toStrictEqual(
          Exit.fail(
            new NotAllowedException({
              message: `You can open up to ${PANEL_TAB_LIMIT} tabs here.`,
            }),
          ),
        );
        expect(yield* tabsOf(BRUNO_MEMBER_ID, conversationId)).toHaveLength(PANEL_TAB_LIMIT);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});

describe("[zero.client] panelTab.rename and remove", () => {
  it.effect(
    "changes only the caller's own tab and ignores missing rows",
    () =>
      Effect.gen(function* () {
        const conversationId = yield* brunoConversation;
        const id = createId();

        yield* addTab({ conversationId, id });
        yield* grantMemberShare({ conversationId, memberId: FABIA_MEMBER_ID });

        const foreignRename = yield* runMutator(panelTabClientMutators.rename, {
          args: { id, title: "Fabia" },
          ctx: fabiaContext,
        }).pipe(Effect.exit);
        const foreignRemove = yield* runMutator(panelTabClientMutators.remove, {
          args: { id },
          ctx: fabiaContext,
        }).pipe(Effect.exit);

        expect(foreignRename).toStrictEqual(Exit.succeed(undefined));
        expect(foreignRemove).toStrictEqual(Exit.succeed(undefined));
        expect(
          (yield* tabsOf(BRUNO_MEMBER_ID, conversationId)).map(({ title }) => title),
        ).toStrictEqual(["Terminal"]);

        yield* runMutator(panelTabClientMutators.rename, {
          args: { id, title: " Server logs " },
          ctx: brunoContext,
        });

        expect(
          (yield* tabsOf(BRUNO_MEMBER_ID, conversationId)).map(({ title }) => title),
        ).toStrictEqual(["Server logs"]);

        yield* runMutator(panelTabClientMutators.remove, { args: { id }, ctx: brunoContext });

        const replay = yield* runMutator(panelTabClientMutators.remove, {
          args: { id },
          ctx: brunoContext,
        }).pipe(Effect.exit);

        expect(replay).toStrictEqual(Exit.succeed(undefined));
        expect(yield* tabsOf(BRUNO_MEMBER_ID, conversationId)).toStrictEqual([]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});

describe("[zero.client] panelTab.reorder", () => {
  it.effect(
    "moves the tab between its neighbours and re-derives stale candidate positions",
    () =>
      Effect.gen(function* () {
        const conversationId = yield* brunoConversation;

        yield* addTab({ conversationId });
        yield* addTab({ conversationId });
        yield* addTab({ conversationId });

        const [first, second, third] = yield* tabsOf(BRUNO_MEMBER_ID, conversationId);

        if (!(first && second && third)) throw new Error("expected three tabs");

        yield* runMutator(panelTabClientMutators.reorder, {
          args: { id: third.id, position: "zz", beforeId: first.id, afterId: second.id },
          ctx: brunoContext,
        });

        const reordered = yield* tabsOf(BRUNO_MEMBER_ID, conversationId);

        expect(reordered.map(({ id }) => id)).toStrictEqual([first.id, third.id, second.id]);
        expect(reordered[1]?.position).not.toBe("zz");

        yield* grantMemberShare({ conversationId, memberId: FABIA_MEMBER_ID });

        const foreign = yield* runMutator(panelTabClientMutators.reorder, {
          args: { id: second.id, position: "a", beforeId: null, afterId: first.id },
          ctx: fabiaContext,
        }).pipe(Effect.exit);

        expect(foreign).toStrictEqual(Exit.succeed(undefined));
        expect((yield* tabsOf(BRUNO_MEMBER_ID, conversationId)).map(({ id }) => id)).toStrictEqual([
          first.id,
          third.id,
          second.id,
        ]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});
