import type { AnyBlockDef } from "#app/blockBase";
import type { Session, StoredBlock } from "./state";
import type { BlockTree, InsertOptions, TestBlock } from "./types";
import { Clock, Effect, HashMap, Option, Predicate, Ref } from "effect";
import { expectTreeEffect, withActions } from "./check";
import { decodeState, encodeState } from "./codec";
import { TEST_CONVERSATION_ID } from "./defaults";
import { deliver } from "./deliver";
import { ReintersectTestBlockMissingError, ReintersectTestReopenRefusedError } from "./errors";
import { nextId } from "./state";
import { treeFor } from "./tree";
import { InsertedSchema, RenderedSchema } from "./wire";

interface Rendered {
  readonly tree: unknown;
  readonly actions: StoredBlock["actions"];
}

const asRecord = (value: unknown) => (Predicate.isRecord(value) ? value : {});

const placeholderTree = (stored: StoredBlock): BlockTree => ({
  type: "uiBlock",
  attrs: { catalog: 1, summary: stored.def["~spec"].title },
  content: [],
});

export const wireBlock = (stored: StoredBlock) => ({
  id: stored.id,
  type: stored.def.type,
  props: stored.props,
  state: stored.state,
  revision: stored.revision,
});

export const checkRendered = (session: Session, rendered: Rendered) =>
  expectTreeEffect(rendered, { actions: rendered.actions, validator: session.state.validator });

export const saveBlock = (session: Session, stored: StoredBlock) =>
  Effect.as(Ref.update(session.state.blocks, HashMap.set(stored.id, stored)), stored);

export const findStored = (session: Session, blockId: string) =>
  Effect.flatMap(Ref.get(session.state.blocks), (blocks) =>
    Option.match(HashMap.get(blocks, blockId), {
      onNone: () =>
        Effect.fail(
          new ReintersectTestBlockMissingError({
            message: `The test host has no block "${blockId}". Render or insert it first.`,
            blockId,
          }),
        ),
      onSome: Effect.succeed,
    }),
  );

export const toTestBlock = <B extends AnyBlockDef>(stored: StoredBlock) =>
  Effect.map(
    decodeState(stored.def, stored.state),
    (state): TestBlock<B> => ({
      "~block": stored.def as B,
      id: stored.id,
      type: stored.def.type,
      props: stored.props,
      state,
      storedState: stored.state,
      revision: stored.revision,
      tree: withActions(stored.tree ?? placeholderTree(stored), stored.actions),
      actions: stored.actions,
      final: stored.final,
      creatorId: stored.creatorId,
      renders: stored.renders,
    }),
  );

export const renderStored = Effect.fn("ReintersectTest.renderStored")(function* (
  session: Session,
  stored: StoredBlock,
) {
  const rendered = yield* deliver({
    session,
    type: "block.render",
    data: { block: wireBlock(stored), mode: "interactive" },
    result: RenderedSchema,
  });
  const tree = yield* checkRendered(session, rendered);
  const now = yield* Clock.currentTimeMillis;

  return yield* saveBlock(session, {
    ...stored,
    tree,
    actions: rendered.actions,
    renders: stored.renders + 1,
    renderedAt: now,
    stale: false,
  });
});

const freshBlock = (session: Session, block: AnyBlockDef, props: unknown) =>
  Effect.gen(function* () {
    const id = yield* nextId(session.state, "blk");
    const now = yield* Clock.currentTimeMillis;

    return {
      def: block,
      id,
      props,
      state: asRecord(block["~spec"].initialState),
      revision: 0,
      tree: undefined,
      actions: {},
      final: undefined,
      creatorId: session.actor.memberId,
      renders: 0,
      renderedAt: now,
      stale: true,
    } satisfies StoredBlock;
  });

export const renderBlock = Effect.fn("ReintersectTest.render")(function* <B extends AnyBlockDef>(
  session: Session,
  block: B,
  values: { readonly props: unknown; readonly state?: unknown },
) {
  const fresh = yield* freshBlock(session, block, values.props);
  const state = values.state === undefined ? fresh.state : yield* encodeState(block, values.state);

  return yield* toTestBlock<B>(yield* renderStored(session, { ...fresh, state }));
});

export const insertBlock = Effect.fn("ReintersectTest.insert")(function* <B extends AnyBlockDef>(
  session: Session,
  block: B,
  values: { readonly props: unknown; readonly options: InsertOptions },
) {
  const { options } = values;
  const inserted = yield* deliver({
    session,
    type: "block.insert",
    data: {
      type: block.type,
      props: values.props,
      target: {
        conversationId:
          options.conversationId ??
          (options.circleId === undefined ? TEST_CONVERSATION_ID : undefined),
        circleId: options.circleId,
      },
    },
    result: InsertedSchema,
  });
  const tree = yield* checkRendered(session, inserted);
  const fresh = yield* freshBlock(session, block, values.props);

  const stored = yield* saveBlock(session, {
    ...fresh,
    state: inserted.state,
    tree,
    actions: inserted.actions,
    renders: 1,
    stale: false,
  });
  return yield* toTestBlock<B>(stored);
});

const isStale = (stored: StoredBlock, now: number) => {
  const { staleAfter } = stored.def["~spec"];

  return (
    stored.tree === undefined ||
    stored.stale ||
    (staleAfter !== undefined && now - stored.renderedAt >= staleAfter * 1000)
  );
};

export const viewStored = Effect.fn("ReintersectTest.view")(function* (
  session: Session,
  blockId: string,
) {
  const stored = yield* findStored(session, blockId);
  const now = yield* Clock.currentTimeMillis;

  return stored.final === undefined && isStale(stored, now)
    ? yield* renderStored(session, stored)
    : stored;
});

export const visibleTree = (session: Session, stored: StoredBlock) =>
  withActions(
    treeFor(stored.tree ?? placeholderTree(stored), {
      viewer: session.actor,
      creatorId: stored.creatorId,
    }),
    stored.actions,
  );

const mayReopen = (session: Session, stored: StoredBlock) =>
  session.actor.role !== "member" ||
  stored.creatorId === undefined ||
  stored.creatorId === session.actor.memberId;

export const reopenStored = Effect.fn("ReintersectTest.reopen")(function* (
  session: Session,
  blockId: string,
) {
  const stored = yield* findStored(session, blockId);
  const refuse = (message: string) => new ReintersectTestReopenRefusedError({ message, blockId });

  if (stored.final === undefined) return stored;
  if (!stored.def["~spec"].reopenable)
    return yield* refuse(`Block "${stored.def.type}" is not reopenable.`);
  if (!mayReopen(session, stored))
    return yield* refuse("Only the creator or an admin can reopen a block.");
  return yield* renderStored(session, { ...stored, final: undefined });
});
