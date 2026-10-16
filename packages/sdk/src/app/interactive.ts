import type {
  ReintersectAppBlockActionDataSchema,
  ReintersectAppBlockInsertDataSchema,
  ReintersectAppBlockRenderDataSchema,
  ReintersectAppSelectSearchDataSchema,
} from "@reintersect/api/apps";
import type { DeliveryContext } from "./context";
import type { ActionSpec, BlockSpec, RuntimeActionContext } from "./specTypes";
import { Array, Effect, Option, Predicate, Record } from "effect";
import { pieceServices } from "./context";
import { ReintersectAppPieceUnknownError } from "./errors";
import { invokeHandler, validateWith } from "./handlers";
import { ActionOutcomeSchema, decodeOutcome, wireFinal, wireNotice } from "./outcomes";
import { renderBlockTree } from "./render";

type DeliveredBlock = (typeof ReintersectAppBlockRenderDataSchema.Type)["block"];

const unknownPiece = (piece: ReintersectAppPieceUnknownError["piece"], pieceName: string) =>
  new ReintersectAppPieceUnknownError({
    message: `This app has no ${piece} named "${pieceName}". Add it to the app before deploying.`,
    piece,
    pieceName,
  });

export const findBlock = (delivery: DeliveryContext, type: string) =>
  Option.match(
    Array.findFirst(delivery.app.blocks, (block) => block.type === type),
    {
      onNone: () => Effect.fail(unknownPiece("block", type)),
      onSome: Effect.succeed,
    },
  );

const findAction = (block: BlockSpec, name: string) =>
  Option.match(
    Array.findFirst(Record.values(block.actions), (action) => action.name === name),
    {
      onNone: () => Effect.fail(unknownPiece("action", name)),
      onSome: Effect.succeed,
    },
  );

const optionalValue = (schema: ActionSpec["args"], value: unknown, target: "args" | "input") =>
  schema === undefined ? Effect.void : validateWith(schema, value, target);

export const renderBlock = Effect.fn("ReintersectApp.renderDeliveredBlock")(function* (
  delivery: DeliveryContext,
  block: BlockSpec,
  values: { readonly props: unknown; readonly state: unknown },
) {
  const services = yield* pieceServices(delivery, block);
  const props = yield* validateWith(block.props, values.props, "props");
  const state = yield* validateWith(block.state, values.state, "state");

  return yield* renderBlockTree({
    block,
    props,
    state,
    env: services.env,
    config: services.config,
    family: delivery.app.options.family,
  });
});

export const blockRender = Effect.fn("ReintersectApp.blockRender")(function* (
  delivery: DeliveryContext,
  data: typeof ReintersectAppBlockRenderDataSchema.Type,
) {
  const block = yield* findBlock(delivery, data.block.type);

  return yield* renderBlock(delivery, block, data.block);
});

export const blockInsert = Effect.fn("ReintersectApp.blockInsert")(function* (
  delivery: DeliveryContext,
  data: typeof ReintersectAppBlockInsertDataSchema.Type,
) {
  const block = yield* findBlock(delivery, data.type);
  const state = yield* validateWith(block.state, block.initialState, "state");

  const rendered = yield* renderBlock(delivery, block, { props: data.props, state });
  return { state, ...rendered };
});

interface RunActionOptions {
  readonly delivery: DeliveryContext;
  readonly block: BlockSpec;
  readonly delivered: DeliveredBlock;
  readonly action: { readonly name: string; readonly args?: unknown };
  readonly extra: Pick<RuntimeActionContext, "interactionToken" | "query" | "tallies"> & {
    readonly input?: unknown;
  };
}

const runAction = Effect.fn("ReintersectApp.runAction")(function* (options: RunActionOptions) {
  const { block, delivered, delivery, extra } = options;
  const action = yield* findAction(block, options.action.name);
  const services = yield* pieceServices(delivery, action);
  const props = yield* validateWith(block.props, delivered.props, "props");
  const state = yield* validateWith(block.state, delivered.state, "state");
  const args = yield* optionalValue(action.args, options.action.args, "args");
  const input =
    "input" in extra ? yield* optionalValue(action.input, extra.input, "input") : undefined;
  const slice =
    action.state === undefined ? undefined : yield* validateWith(action.state, state, "state");

  const handler = `Action "${action.name}"`;
  const result = yield* invokeHandler(handler, () =>
    action.handle({
      ...services,
      args,
      input,
      state: slice,
      tallies: extra.tallies,
      query: extra.query,
      interactionToken: extra.interactionToken,
      block: {
        id: delivered.id,
        type: delivered.type,
        props: delivered.props,
        state: delivered.state,
        revision: delivered.revision,
      },
    }),
  );
  const outcome = yield* decodeOutcome(ActionOutcomeSchema, result, handler);
  return { outcome, props, state };
});

const talliesOf = (tallies: Readonly<Record<string, Readonly<Record<string, number>>>>) =>
  Record.mapKeys(tallies, (key) => (key.startsWith("i:") ? key.slice(2) : key));

export const blockAction = Effect.fn("ReintersectApp.blockAction")(function* (
  delivery: DeliveryContext,
  data: typeof ReintersectAppBlockActionDataSchema.Type,
) {
  const block = yield* findBlock(delivery, data.block.type);
  const { outcome, state } = yield* runAction({
    delivery,
    block,
    delivered: data.block,
    action: data.action,
    extra: {
      input: data.input,
      tallies: talliesOf(data.tallies),
      query: undefined,
      interactionToken: data.interactionToken,
    },
  });
  const nextState =
    outcome.state === undefined
      ? undefined
      : yield* validateWith(
          block.state,
          Record.filter(
            { ...(Predicate.isRecord(state) ? state : {}), ...outcome.state },
            (value) => value !== undefined,
          ),
          "state",
        );
  const rendered =
    nextState === undefined
      ? undefined
      : yield* renderBlock(delivery, block, { props: data.block.props, state: nextState });

  return {
    ...(rendered === undefined ? {} : { state: nextState, ...rendered }),
    notice: wireNotice(outcome.notice),
    fieldErrors: outcome.fieldErrors,
    openUrl: outcome.openUrl,
    final: wireFinal(outcome.final),
    notify: outcome.notify,
    revalidate: outcome.revalidate,
  };
});

export const selectSearch = Effect.fn("ReintersectApp.selectSearch")(function* (
  delivery: DeliveryContext,
  data: typeof ReintersectAppSelectSearchDataSchema.Type,
) {
  const block = yield* findBlock(delivery, data.block.type);
  const { outcome } = yield* runAction({
    delivery,
    block,
    delivered: data.block,
    action: data.action,
    extra: { tallies: {}, query: data.query, interactionToken: undefined },
  });

  return { options: Array.take(outcome.options ?? [], 50) };
});
