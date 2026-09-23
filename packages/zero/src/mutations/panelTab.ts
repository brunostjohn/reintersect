import { TransactionService } from "@reintersect/effect/clientServices";
import { Cuid2Schema } from "@reintersect/effect/schema";
import { Clock, Effect, Option, Schema } from "effect";
import { builder } from "#builder";
import { defineEffectMutator } from "#effect/client";
import { NotAllowedException } from "#effect/errors";
import { writableAgentConversationById } from "#helpers/index";
import { resolveAppendPosition, resolveBetweenPosition } from "#mutations/position";

export const PANEL_TAB_LIMIT = 8;

export const PANEL_TAB_TITLE_MAX_LENGTH = 60;

const PanelTabKindSchema = Schema.Literal("terminal");

const PanelTabTitleSchema = Schema.Trim.pipe(
  Schema.nonEmptyString(),
  Schema.maxLength(PANEL_TAB_TITLE_MAX_LENGTH),
);

export const AddPanelTabArgsSchema = Schema.Struct({
  id: Cuid2Schema,
  conversationId: Cuid2Schema,
  kind: PanelTabKindSchema,
  title: PanelTabTitleSchema,
  position: Schema.String,
});

export const RenamePanelTabArgsSchema = Schema.Struct({
  id: Cuid2Schema,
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

export const panelTabClientMutators = {
  add: defineEffectMutator(
    AddPanelTabArgsSchema,
    Effect.fn("panelTab.add.client")(function* ({
      args: { id, conversationId, kind, title, position },
      ctx,
    }) {
      const tx = yield* TransactionService;
      const now = yield* Clock.currentTimeMillis;

      const existing = yield* tx.run(
        builder.memberAgentConversationPanelTab.where("id", "=", id).one(),
      );

      if (existing) return;

      const conversation = yield* tx.run(
        writableAgentConversationById(ctx, conversationId)(builder.memberAgentConversation).one(),
      );

      yield* Effect.fail(
        new NotAllowedException({ message: "You can't add tabs to this conversation." }),
      ).pipe(Effect.when(() => conversation === undefined));

      const tabs = yield* tx.run(
        builder.memberAgentConversationPanelTab
          .where("memberId", "=", ctx.memberId)
          .where("conversationId", "=", conversationId)
          .orderBy("position", "asc")
          .orderBy("id", "asc"),
      );

      yield* Effect.fail(
        new NotAllowedException({ message: `You can open up to ${PANEL_TAB_LIMIT} tabs here.` }),
      ).pipe(Effect.when(() => tabs.length >= PANEL_TAB_LIMIT));

      const last = tabs.at(-1);

      yield* tx.mutate.memberAgentConversationPanelTab.insert({
        id,
        memberId: ctx.memberId,
        conversationId,
        kind,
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
