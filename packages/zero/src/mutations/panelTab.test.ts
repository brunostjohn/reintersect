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
  seedCodingCommand,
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

interface AddCommandTabOptions {
  conversationId: string;
  commandId: string;
  ctx?: typeof brunoContext;
  id?: string;
}

const addCommandTab = ({
  conversationId,
  commandId,
  ctx = brunoContext,
  id = createId(),
}: AddCommandTabOptions) =>
  runMutator(panelTabClientMutators.add, {
    args: {
      id,
      conversationId,
      kind: "commandTerminal",
      targetId: commandId,
      title: "python3",
      position: "a0",
    },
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

describe("[zero.client] panelTab.add for a command terminal", () => {
  it.effect(
    "lets a reader attach to a command and keeps one tab per command",
    () =>
      Effect.gen(function* () {
        const conversationId = yield* brunoConversation;
        const commandId = yield* seedCodingCommand({ conversationId });
        const otherCommandId = yield* seedCodingCommand({ conversationId });
        const id = createId();

        yield* grantMemberShare({ conversationId, memberId: FABIA_MEMBER_ID, permission: "read" });

        expect(
          yield* addCommandTab({ conversationId, commandId, ctx: fabiaContext, id }),
        ).toStrictEqual(Exit.succeed(undefined));
        expect(
          yield* addCommandTab({ conversationId, commandId, ctx: fabiaContext }),
        ).toStrictEqual(Exit.succeed(undefined));
        expect(
          yield* addCommandTab({ conversationId, commandId: otherCommandId, ctx: fabiaContext }),
        ).toStrictEqual(Exit.succeed(undefined));

        const tabs = yield* tabsOf(FABIA_MEMBER_ID, conversationId);

        expect(tabs.map(({ kind, targetId }) => ({ kind, targetId }))).toStrictEqual([
          { kind: "commandTerminal", targetId: commandId },
          { kind: "commandTerminal", targetId: otherCommandId },
        ]);
        expect(tabs[0]?.id).toBe(id);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "rejects callers who cannot read the conversation and counts against the tab limit",
    () =>
      Effect.gen(function* () {
        const conversationId = yield* brunoConversation;
        const commandId = yield* seedCodingCommand({ conversationId });

        expect(
          yield* addCommandTab({ conversationId, commandId, ctx: fabiaContext }),
        ).toStrictEqual(
          Exit.fail(
            new NotAllowedException({ message: "You can't add tabs to this conversation." }),
          ),
        );

        yield* Effect.forEach(Array.range(1, PANEL_TAB_LIMIT), () => addTab({ conversationId }), {
          discard: true,
        });

        expect(yield* addCommandTab({ conversationId, commandId })).toStrictEqual(
          Exit.fail(
            new NotAllowedException({
              message: `You can open up to ${PANEL_TAB_LIMIT} tabs here.`,
            }),
          ),
        );
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});

interface AddActivityTabOptions {
  conversationId: string;
  ctx?: typeof brunoContext;
}

const addActivityTab = ({ conversationId, ctx = brunoContext }: AddActivityTabOptions) =>
  runMutator(panelTabClientMutators.add, {
    args: { id: createId(), conversationId, kind: "activity", title: "Activity", position: "a0" },
    ctx,
  }).pipe(Effect.exit);

interface AddSubagentTabOptions {
  conversationId: string;
  taskId: string;
  ctx?: typeof brunoContext;
}

const addSubagentTab = ({ conversationId, taskId, ctx = brunoContext }: AddSubagentTabOptions) =>
  runMutator(panelTabClientMutators.add, {
    args: {
      id: createId(),
      conversationId,
      kind: "subagent",
      targetId: taskId,
      title: "Audit the billing webhooks",
      position: "a0",
    },
    ctx,
  }).pipe(Effect.exit);

const seedSubagentTask = (conversationId: string) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    const task = yield* db.memberAgentConversationTask.create({
      data: {
        conversationId,
        kind: "Subagent",
        description: "Audit the billing webhooks",
        startedAt: at(0),
      },
    });

    return task.id;
  });

const lockToCodex = (conversationId: string) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    yield* db.memberAgentConversation.update({
      where: { id: conversationId },
      data: { conversationType: "codex" },
    });
  });

describe("[zero.client] panelTab.add for activity surfaces", () => {
  it.effect(
    "lets a reader open one Activity tab and ignores a second",
    () =>
      Effect.gen(function* () {
        const conversationId = yield* brunoConversation;

        yield* grantMemberShare({ conversationId, memberId: FABIA_MEMBER_ID, permission: "read" });

        expect(yield* addActivityTab({ conversationId, ctx: fabiaContext })).toStrictEqual(
          Exit.succeed(undefined),
        );
        expect(yield* addActivityTab({ conversationId, ctx: fabiaContext })).toStrictEqual(
          Exit.succeed(undefined),
        );
        expect(
          (yield* tabsOf(FABIA_MEMBER_ID, conversationId)).map(({ kind, targetId }) => ({
            kind,
            targetId,
          })),
        ).toStrictEqual([{ kind: "activity", targetId: null }]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "keeps one tab per subagent for a reader",
    () =>
      Effect.gen(function* () {
        const conversationId = yield* brunoConversation;
        const taskId = yield* seedSubagentTask(conversationId);

        yield* grantMemberShare({ conversationId, memberId: FABIA_MEMBER_ID, permission: "read" });

        expect(yield* addSubagentTab({ conversationId, taskId, ctx: fabiaContext })).toStrictEqual(
          Exit.succeed(undefined),
        );
        expect(yield* addSubagentTab({ conversationId, taskId, ctx: fabiaContext })).toStrictEqual(
          Exit.succeed(undefined),
        );
        expect(
          (yield* tabsOf(FABIA_MEMBER_ID, conversationId)).map(({ kind, targetId }) => ({
            kind,
            targetId,
          })),
        ).toStrictEqual([{ kind: "subagent", targetId: taskId }]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "opens Activity and subagent tabs for a Codex conversation now that it reports background agents",
    () =>
      Effect.gen(function* () {
        const conversationId = yield* brunoConversation;
        const taskId = yield* seedSubagentTask(conversationId);

        yield* lockToCodex(conversationId);

        expect(yield* addActivityTab({ conversationId })).toStrictEqual(Exit.succeed(undefined));
        expect(yield* addSubagentTab({ conversationId, taskId })).toStrictEqual(
          Exit.succeed(undefined),
        );
        expect(
          (yield* tabsOf(BRUNO_MEMBER_ID, conversationId)).map(({ kind, targetId }) => ({
            kind,
            targetId,
          })),
        ).toStrictEqual([
          { kind: "activity", targetId: null },
          { kind: "subagent", targetId: taskId },
        ]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "counts subagent tabs against the tab limit",
    () =>
      Effect.gen(function* () {
        const conversationId = yield* brunoConversation;
        const taskId = yield* seedSubagentTask(conversationId);

        yield* Effect.forEach(Array.range(1, PANEL_TAB_LIMIT), () => addTab({ conversationId }), {
          discard: true,
        });

        expect(yield* addSubagentTab({ conversationId, taskId })).toStrictEqual(
          Exit.fail(
            new NotAllowedException({
              message: `You can open up to ${PANEL_TAB_LIMIT} tabs here.`,
            }),
          ),
        );
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});

const addReviewTab = ({ conversationId, ctx = brunoContext }: AddActivityTabOptions) =>
  runMutator(panelTabClientMutators.add, {
    args: { id: createId(), conversationId, kind: "review", title: "Review", position: "a0" },
    ctx,
  }).pipe(Effect.exit);

describe("[zero.client] panelTab.add for the review tab", () => {
  it.effect(
    "keeps one Review tab for a writer and refuses a reader",
    () =>
      Effect.gen(function* () {
        const conversationId = yield* brunoConversation;

        yield* grantMemberShare({ conversationId, memberId: FABIA_MEMBER_ID, permission: "read" });

        expect(yield* addReviewTab({ conversationId })).toStrictEqual(Exit.succeed(undefined));
        expect(yield* addReviewTab({ conversationId })).toStrictEqual(Exit.succeed(undefined));
        expect(yield* addReviewTab({ conversationId, ctx: fabiaContext })).toStrictEqual(
          Exit.fail(
            new NotAllowedException({ message: "You can't add tabs to this conversation." }),
          ),
        );
        expect(
          (yield* tabsOf(BRUNO_MEMBER_ID, conversationId)).map(({ kind, targetId }) => ({
            kind,
            targetId,
          })),
        ).toStrictEqual([{ kind: "review", targetId: null }]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});

const addAppTab = ({ conversationId, ctx = brunoContext }: AddTabOptions) =>
  runMutator(panelTabClientMutators.add, {
    args: { id: createId(), conversationId, kind: "app", title: "App", position: "a0" },
    ctx,
  }).pipe(Effect.exit);

describe("[zero.client] panelTab.add for the app tab", () => {
  it.effect(
    "keeps one App tab per member, readers included",
    () =>
      Effect.gen(function* () {
        const conversationId = yield* brunoConversation;

        yield* grantMemberShare({ conversationId, memberId: FABIA_MEMBER_ID, permission: "read" });

        expect(yield* addAppTab({ conversationId })).toStrictEqual(Exit.succeed(undefined));
        expect(yield* addAppTab({ conversationId })).toStrictEqual(Exit.succeed(undefined));
        expect(yield* addAppTab({ conversationId, ctx: fabiaContext })).toStrictEqual(
          Exit.succeed(undefined),
        );
        expect(
          (yield* tabsOf(BRUNO_MEMBER_ID, conversationId)).map(({ kind, targetId }) => ({
            kind,
            targetId,
          })),
        ).toStrictEqual([{ kind: "app", targetId: null }]);
        expect(yield* tabsOf(FABIA_MEMBER_ID, conversationId)).toHaveLength(1);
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

interface AddBrowserTabOptions {
  conversationId: string;
  previewId: string | null;
  path?: string | null;
  id?: string;
}

const addBrowserTab = ({
  conversationId,
  previewId,
  path = null,
  id = createId(),
}: AddBrowserTabOptions) =>
  runMutator(panelTabClientMutators.add, {
    args: {
      id,
      conversationId,
      kind: "browser",
      targetId: previewId,
      path,
      title: "Storefront",
      position: "a0",
    },
    ctx: brunoContext,
  }).pipe(Effect.exit);

describe("[zero.client] panelTab for a browser tab", () => {
  it.effect(
    "keeps one tab per preview, allows a blank tab, and stores the path",
    () =>
      Effect.gen(function* () {
        const conversationId = yield* brunoConversation;
        const previewId = createId();

        yield* addBrowserTab({ conversationId, previewId, path: "/settings?tab=billing" });
        yield* addBrowserTab({ conversationId, previewId, path: "/" });
        yield* addBrowserTab({ conversationId, previewId: null });

        expect(
          (yield* tabsOf(BRUNO_MEMBER_ID, conversationId)).map(({ kind, targetId, path }) => ({
            kind,
            targetId,
            path,
          })),
        ).toStrictEqual([
          { kind: "browser", targetId: previewId, path: "/settings?tab=billing" },
          { kind: "browser", targetId: null, path: null },
        ]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "rejects a path that could leave the preview host",
    () =>
      Effect.gen(function* () {
        const conversationId = yield* brunoConversation;

        const exits = yield* Effect.forEach(
          ["//evil.example", "/\\evil.example", "settings"],
          (path) => addBrowserTab({ conversationId, previewId: createId(), path }),
        );

        expect(exits.every(Exit.isFailure)).toBe(true);
        expect(yield* tabsOf(BRUNO_MEMBER_ID, conversationId)).toStrictEqual([]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "navigates only the caller's own browser tabs",
    () =>
      Effect.gen(function* () {
        const conversationId = yield* brunoConversation;
        const browserId = createId();
        const terminalId = createId();
        const previewId = createId();
        const navigateTo = (id: string, ctx = brunoContext) =>
          runMutator(panelTabClientMutators.navigate, {
            args: { id, targetId: previewId, path: "/checkout", title: "Checkout" },
            ctx,
          }).pipe(Effect.exit);

        yield* addBrowserTab({ conversationId, previewId: null, id: browserId });
        yield* addTab({ conversationId, id: terminalId });
        yield* grantMemberShare({ conversationId, memberId: FABIA_MEMBER_ID });

        expect(yield* navigateTo(browserId, fabiaContext)).toStrictEqual(Exit.succeed(undefined));
        expect(yield* navigateTo(terminalId)).toStrictEqual(Exit.succeed(undefined));
        expect(
          (yield* tabsOf(BRUNO_MEMBER_ID, conversationId)).map(({ targetId, path, title }) => ({
            targetId,
            path,
            title,
          })),
        ).toStrictEqual([
          { targetId: null, path: null, title: "Storefront" },
          { targetId: null, path: null, title: "Terminal" },
        ]);

        expect(yield* navigateTo(browserId)).toStrictEqual(Exit.succeed(undefined));
        expect(
          (yield* tabsOf(BRUNO_MEMBER_ID, conversationId)).map(({ targetId, path, title }) => ({
            targetId,
            path,
            title,
          }))[0],
        ).toStrictEqual({ targetId: previewId, path: "/checkout", title: "Checkout" });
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
