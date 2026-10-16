import type { AnyBlockDef } from "#app/blockBase";
import type { Session, StoredBlock } from "./state";
import type { ActionCall, ActResult } from "./types";
import { Effect, Option } from "effect";
import {
  checkRendered,
  findStored,
  renderStored,
  saveBlock,
  toTestBlock,
  visibleTree,
  wireBlock,
} from "./blocks";
import { withActions } from "./check";
import { TEST_INTERACTION_TOKEN } from "./defaults";
import { deliver } from "./deliver";
import { ReintersectTestBlockFinalError, ReintersectTestControlMissingError } from "./errors";
import { nextId } from "./state";
import { buttonOf } from "./tree";
import { wireTallies } from "./votes";
import { ActedSchema, OptionsSchema } from "./wire";

export interface RunCallOptions {
  readonly session: Session;
  readonly stored: StoredBlock;
  readonly call: ActionCall;
  readonly input?: unknown;
}

const callOf = (name: string, args: unknown): ActionCall =>
  args === undefined ? { name } : { name, args };

const actionName = (stored: StoredBlock, key: string) =>
  Option.match(Option.fromNullable(stored.def["~spec"].actions[key]), {
    onNone: () => key,
    onSome: ({ name }) => name,
  });

const refuseFinal = (stored: StoredBlock) =>
  new ReintersectTestBlockFinalError({
    message: `Block "${stored.id}" is final: Reintersect no longer calls the app for it.`,
    blockId: stored.id,
  });

export const runCall = Effect.fn("ReintersectTest.runCall")(function* <B extends AnyBlockDef>(
  options: RunCallOptions,
) {
  const { call, session, stored } = options;

  if (stored.final !== undefined) return yield* refuseFinal(stored);

  const result = yield* deliver({
    session,
    type: "block.action",
    data: {
      block: wireBlock(stored),
      action: call,
      ...(options.input === undefined ? {} : { input: options.input }),
      tallies: yield* wireTallies(session, stored),
      invocationId: yield* nextId(session.state, "inv"),
      interactionToken: TEST_INTERACTION_TOKEN,
    },
    result: ActedSchema,
  });
  const rendered =
    result.tree === undefined || result.actions === undefined
      ? undefined
      : {
          tree: yield* checkRendered(session, { tree: result.tree, actions: result.actions }),
          actions: result.actions,
        };

  const next = yield* saveBlock(session, {
    ...stored,
    state: result.state ?? stored.state,
    revision: result.state === undefined ? stored.revision : stored.revision + 1,
    tree: rendered?.tree ?? stored.tree,
    actions: rendered?.actions ?? stored.actions,
    final: result.final ?? stored.final,
  });
  const settled =
    result.revalidate === true && next.final === undefined
      ? yield* renderStored(session, next)
      : next;
  const block = yield* toTestBlock<B>(settled);

  return {
    block,
    state: result.state === undefined ? undefined : block.state,
    tree: rendered === undefined ? undefined : withActions(rendered.tree, rendered.actions),
    notice: result.notice,
    fieldErrors: result.fieldErrors,
    openUrl: result.openUrl,
    final: result.final,
    notify: result.notify ?? [],
    revalidated: result.revalidate ?? false,
  } satisfies ActResult<B>;
});

export interface ActOptions {
  readonly key: string;
  readonly args?: unknown;
  readonly input?: unknown;
}

export const actOn = Effect.fn("ReintersectTest.act")(function* <B extends AnyBlockDef>(
  session: Session,
  blockId: string,
  options: ActOptions,
) {
  const stored = yield* findStored(session, blockId);

  return yield* runCall<B>({
    session,
    stored,
    call: callOf(actionName(stored, options.key), options.args),
    input: options.input,
  });
});

const missingControl = (label: string, message: string) =>
  new ReintersectTestControlMissingError({ message, label });

export const pressOn = Effect.fn("ReintersectTest.press")(function* <B extends AnyBlockDef>(
  session: Session,
  blockId: string,
  control: { readonly label: string; readonly input?: unknown },
) {
  const stored = yield* findStored(session, blockId);
  const { label } = control;
  const button = yield* Option.match(
    buttonOf(visibleTree(session, stored), stored.actions, label),
    {
      onNone: () =>
        Effect.fail(
          missingControl(label, `${session.actor.name} sees no control labelled "${label}".`),
        ),
      onSome: Effect.succeed,
    },
  );

  if (button.action === undefined)
    return yield* missingControl(label, `The control "${label}" runs no action.`);
  return yield* runCall<B>({ session, stored, call: button.action, input: control.input });
});

export const searchOn = Effect.fn("ReintersectTest.search")(function* (
  session: Session,
  blockId: string,
  query: { readonly key: string; readonly text: string },
) {
  const stored = yield* findStored(session, blockId);

  if (stored.final !== undefined) return yield* refuseFinal(stored);

  const found = yield* deliver({
    session,
    type: "select.search",
    data: {
      block: wireBlock(stored),
      action: { name: actionName(stored, query.key) },
      query: query.text,
    },
    result: OptionsSchema,
  });
  return found.options;
});
