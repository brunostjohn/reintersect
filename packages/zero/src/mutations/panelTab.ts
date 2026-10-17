import { TransactionService } from "@reintersect/effect/clientServices";
import { PreviewPath } from "@reintersect/effect/previewUrls";
import { Cuid2Schema } from "@reintersect/effect/schema";
import { Clock, Effect, Match, Option, Schema } from "effect";
import { builder } from "#builder";
import { defineEffectMutator } from "#effect/client";
import { NotAllowedException } from "#effect/errors";
import { accessibleAgentConversationById, writableAgentConversationById } from "#helpers/index";
import { guardCapability } from "#mutations/ai/agentLock";
import { resolveAppendPosition, resolveBetweenPosition } from "#mutations/position";

export const PANEL_TAB_LIMIT = 8;

export const PANEL_TAB_TITLE_MAX_LENGTH = 60;

const PanelTabTitleSchema = Schema.Trim.pipe(
  Schema.nonEmptyString(),
  Schema.maxLength(PANEL_TAB_TITLE_MAX_LENGTH),
);

const PanelTabPlacementFields = {
  id: Cuid2Schema,
  conversationId: Cuid2Schema,
  title: PanelTabTitleSchema,
  position: Schema.String,
};

export const AddPanelTabArgsSchema = Schema.Union(
  Schema.Struct({ ...PanelTabPlacementFields, kind: Schema.Literal("terminal") }),
  Schema.Struct({ ...PanelTabPlacementFields, kind: Schema.Literal("activity") }),
  Schema.Struct({ ...PanelTabPlacementFields, kind: Schema.Literal("review") }),
  Schema.Struct({ ...PanelTabPlacementFields, kind: Schema.Literal("app") }),
  Schema.Struct({
    ...PanelTabPlacementFields,
    kind: Schema.Literal("commandTerminal"),
    targetId: Cuid2Schema,
  }),
  Schema.Struct({
    ...PanelTabPlacementFields,
    kind: Schema.Literal("subagent"),
    targetId: Cuid2Schema,
  }),
  Schema.Struct({
    ...PanelTabPlacementFields,
    kind: Schema.Literal("browser"),
    targetId: Schema.NullOr(Cuid2Schema),
    path: Schema.NullOr(PreviewPath),
  }),
);

export type AddPanelTabArgs = typeof AddPanelTabArgsSchema.Type;

export const RenamePanelTabArgsSchema = Schema.Struct({
  id: Cuid2Schema,
  title: PanelTabTitleSchema,
});

export const NavigatePanelTabArgsSchema = Schema.Struct({
  id: Cuid2Schema,
  targetId: Cuid2Schema,
  path: PreviewPath,
  title: PanelTabTitleSchema,
});

export const RemovePanelTabArgsSchema = Schema.Struct({
  id: Cuid2Schema,
});

export const ReorderPanelTabArgsSchema = Schema.Struct({
  id: Cuid2Schema,
  position: Schema.String,
  beforeId: Schema.NullOr(Cuid2Schema),
  afterId: Schema.NullOr(Cuid2Schema),
});

const ownedPanelTab = (memberId: string, id: string) =>
  builder.memberAgentConversationPanelTab
    .where("id", "=", id)
    .where("memberId", "=", memberId)
    .one();

const findOwnedPanelTab = Effect.fn("panelTab.findOwned")(function* (memberId: string, id: string) {
  const tx = yield* TransactionService;

  return yield* tx.run(ownedPanelTab(memberId, id)).pipe(Effect.map(Option.fromNullable));
});

const panelTabTarget = (args: AddPanelTabArgs) =>
  Match.value(args).pipe(
    Match.when({ kind: "commandTerminal" }, ({ targetId }) => targetId),
    Match.when({ kind: "subagent" }, ({ targetId }) => targetId),
    Match.when({ kind: "browser" }, ({ targetId }) => targetId),
    Match.orElse(() => null),
  );

const panelTabPath = (args: AddPanelTabArgs) =>
  Match.value(args).pipe(
    Match.when({ kind: "browser" }, ({ path }) => path),
    Match.orElse(() => null),
  );

const panelTabConversationAccess = (kind: AddPanelTabArgs["kind"]) =>
  Match.value(kind).pipe(
    Match.when("terminal", () => writableAgentConversationById),
    Match.when("review", () => writableAgentConversationById),
    Match.orElse(() => accessibleAgentConversationById),
  );

const showsActivity = (kind: AddPanelTabArgs["kind"]) => kind === "activity" || kind === "subagent";

interface PanelTabIdentity {
  readonly kind: string;
  readonly targetId: string | null;
}

const SINGLETON_KINDS: ReadonlySet<string> = new Set(["activity", "review", "app"]);

const isAlreadyOpen = (
  tabs: ReadonlyArray<PanelTabIdentity>,
  { kind, targetId }: PanelTabIdentity,
) =>
  SINGLETON_KINDS.has(kind)
    ? tabs.some((tab) => tab.kind === kind)
    : targetId !== null && tabs.some((tab) => tab.kind === kind && tab.targetId === targetId);

export const panelTabClientMutators = {
  add: defineEffectMutator(
    AddPanelTabArgsSchema,
    Effect.fn("panelTab.add.client")(function* ({ args, ctx }) {
      const tx = yield* TransactionService;
      const now = yield* Clock.currentTimeMillis;

      const { id, conversationId, kind, title, position } = args;
      const targetId = panelTabTarget(args);
      const existing = yield* tx.run(
        builder.memberAgentConversationPanelTab.where("id", "=", id).one(),
      );

      if (existing) return;

      const conversation = yield* tx.run(
        panelTabConversationAccess(kind)(
          ctx,
          conversationId,
        )(builder.memberAgentConversation).one(),
      );

      if (conversation === undefined) {
        return yield* new NotAllowedException({
          message: "You can't add tabs to this conversation.",
        });
      }

      yield* guardCapability({
        conversationType: conversation.conversationType,
        capability: "activity",
      }).pipe(Effect.when(() => showsActivity(kind)));

      const tabs = yield* tx.run(
        builder.memberAgentConversationPanelTab
          .where("memberId", "=", ctx.memberId)
          .where("conversationId", "=", conversationId)
          .orderBy("position", "asc")
          .orderBy("id", "asc"),
      );

      if (isAlreadyOpen(tabs, { kind, targetId })) return;

      yield* Effect.fail(
        new NotAllowedException({ message: `You can open up to ${PANEL_TAB_LIMIT} tabs here.` }),
      ).pipe(Effect.when(() => tabs.length >= PANEL_TAB_LIMIT));

      const last = tabs.at(-1);

      yield* tx.mutate.memberAgentConversationPanelTab.insert({
        id,
        memberId: ctx.memberId,
        conversationId,
        kind,
        targetId,
        path: panelTabPath(args),
        title,
        position: resolveAppendPosition(last?.position ?? null, position),
        createdAt: now,
        updatedAt: now,
      });
    }),
  ),

  rename: defineEffectMutator(
    RenamePanelTabArgsSchema,
    Effect.fn("panelTab.rename.client")(function* ({ args: { id, title }, ctx: { memberId } }) {
      const tx = yield* TransactionService;
      const now = yield* Clock.currentTimeMillis;

      const tab = yield* findOwnedPanelTab(memberId, id);

      yield* Effect.transposeMapOption(tab, () =>
        tx.mutate.memberAgentConversationPanelTab.update({ id, title, updatedAt: now }),
      );
    }),
  ),

  navigate: defineEffectMutator(
    NavigatePanelTabArgsSchema,
    Effect.fn("panelTab.navigate.client")(function* ({
      args: { id, targetId, path, title },
      ctx: { memberId },
    }) {
      const tx = yield* TransactionService;
      const now = yield* Clock.currentTimeMillis;

      const tab = yield* findOwnedPanelTab(memberId, id);

      yield* Effect.transposeMapOption(
        Option.filter(tab, ({ kind }) => kind === "browser"),
        () =>
          tx.mutate.memberAgentConversationPanelTab.update({
            id,
            targetId,
            path,
            title,
            updatedAt: now,
          }),
      );
    }),
  ),

  remove: defineEffectMutator(
    RemovePanelTabArgsSchema,
    Effect.fn("panelTab.remove.client")(function* ({ args: { id }, ctx: { memberId } }) {
      const tx = yield* TransactionService;

      const tab = yield* findOwnedPanelTab(memberId, id);

      yield* Effect.transposeMapOption(tab, () =>
        tx.mutate.memberAgentConversationPanelTab.delete({ id }),
      );
    }),
  ),

  reorder: defineEffectMutator(
    ReorderPanelTabArgsSchema,
    Effect.fn("panelTab.reorder.client")(function* ({
      args: { id, position, beforeId, afterId },
      ctx: { memberId },
    }) {
      const tx = yield* TransactionService;
      const now = yield* Clock.currentTimeMillis;

      const tab = yield* findOwnedPanelTab(memberId, id);
      const neighbourPosition = Effect.fn("panelTab.neighbourPosition")(function* (
        neighbourId: string | null,
        conversationId: string,
      ) {
        if (neighbourId === null) return null;

        const neighbour = yield* tx.run(ownedPanelTab(memberId, neighbourId));

        return neighbour?.conversationId === conversationId ? neighbour.position : null;
      });

      yield* Effect.transposeMapOption(tab, ({ conversationId }) =>
        Effect.gen(function* () {
          const before = yield* neighbourPosition(beforeId, conversationId);
          const after = yield* neighbourPosition(afterId, conversationId);

          yield* tx.mutate.memberAgentConversationPanelTab.update({
            id,
            position: resolveBetweenPosition(before, after, position),
            updatedAt: now,
          });
        }),
      );
    }),
  ),
};
