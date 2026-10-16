import type { AnyApp } from "#app/appTypes";
import type { AnyBlockDef } from "#app/blockBase";
import type { ReintersectTestHostApi } from "./hostTypes";
import type { PushOf, PushOperation, TestPush } from "./pushTypes";
import type { HostState, Session } from "./state";
import type { BlockTallies, TestBlock, TestViewer } from "./types";
import { Array, Effect, Option, Ref } from "effect";
import { actOn, pressOn, runCall, searchOn } from "./actions";
import { expectProgression, logOf } from "./answerLog";
import {
  findStored,
  insertBlock,
  renderBlock,
  reopenStored,
  toTestBlock,
  viewStored,
  visibleTree,
} from "./blocks";
import { expectTreeEffect } from "./check";
import { settle } from "./deliver";
import { ReintersectTestPushMissingError } from "./errors";
import { runCommand, runMessageAction } from "./invocations";
import { emitEvent, resolveReference, searchReferences } from "./pieces";
import { onChangeOf, recordVote, talliesOf, votersOf } from "./votes";

const DEFAULT_SEARCH_LIMIT = 8;

const isOperation =
  <O extends PushOperation>(operation: O) =>
  (push: TestPush): push is PushOf<O> =>
    push.operation === operation;

const pushesOf = <O extends PushOperation>(state: HostState, operation: O) =>
  Effect.map(Ref.get(state.pushes), Array.filter(isOperation(operation)));

const voteOn = <B extends AnyBlockDef>(
  session: Session,
  blockId: string,
  input: string,
  value: string | ReadonlyArray<string>,
) =>
  Effect.gen(function* () {
    const stored = yield* findStored(session, blockId);

    yield* recordVote(session, stored, { input, value });
    return yield* Option.match(onChangeOf(stored, input), {
      onNone: () => toTestBlock<B>(stored),
      onSome: (call) => Effect.map(runCall<B>({ session, stored, call }), ({ block }) => block),
    });
  });

export const makeEngine = <A extends AnyApp>(
  state: HostState,
  actor: TestViewer,
): ReintersectTestHostApi<A> => {
  const session: Session = { state, actor };

  return {
    actor,
    as: (viewer) => makeEngine<A>(state, viewer),
    render: (block, props, blockState) => renderBlock(session, block, { props, state: blockState }),
    insert: (block, props, options = {}) => insertBlock(session, block, { props, options }),
    act: (block, action, ...[args, input]) =>
      actOn(session, block.id, { key: action, args, input }),
    press: (block, label, input) => pressOn(session, block.id, { label, input }),
    vote: (block, input, value) => voteOn(session, block.id, input, value),
    tallies: <B extends AnyBlockDef>(block: TestBlock<B>) =>
      Effect.flatMap(findStored(session, block.id), (stored) =>
        Effect.map(talliesOf(session, stored), (tallies) => tallies as BlockTallies<B>),
      ),
    voters: (block, input, value) =>
      Effect.flatMap(findStored(session, block.id), (stored) =>
        votersOf(session, stored, { input, value }),
      ),
    view: <B extends AnyBlockDef>(block: TestBlock<B>) =>
      Effect.flatMap(viewStored(session, block.id), (stored) => toTestBlock<B>(stored)),
    visible: (block) =>
      Effect.map(viewStored(session, block.id), (stored) => visibleTree(session, stored)),
    block: (blockId) => Effect.flatMap(viewStored(session, blockId), toTestBlock),
    reopen: <B extends AnyBlockDef>(block: TestBlock<B>) =>
      Effect.flatMap(reopenStored(session, block.id), (stored) => toTestBlock<B>(stored)),
    search: (block, action, query) => searchOn(session, block.id, { key: action, text: query }),
    resolveReference: (url) => resolveReference(session, url),
    searchReferences: (kind, query, limit = DEFAULT_SEARCH_LIMIT) =>
      searchReferences(session, { kind, query, limit }),
    runMessageAction: (id, message, options = {}) =>
      runMessageAction(session, { id, message, options }),
    runCommand: (name, options = {}, invocation = {}) =>
      runCommand(session, { name, options, invocation }),
    emit: (event, data, options = {}) => emitEvent(session, { type: event, data, options }),
    answersOf: (interactionToken) =>
      Effect.map(logOf(state, interactionToken), ({ answers, final }) => ({ answers, final })),
    expectProgression: (interactionToken, steps) =>
      expectProgression(state, interactionToken, steps),
    pushes: Ref.get(state.pushes),
    pushesOf: (operation) => pushesOf(state, operation),
    expectPushed: (operation, match = () => true) =>
      Effect.flatMap(pushesOf(state, operation), (pushes) =>
        Option.match(Array.findFirst(pushes, match), {
          onNone: () =>
            Effect.fail(
              new ReintersectTestPushMissingError({
                message: `Expected a matching ${operation} push; saw ${pushes.length} ${operation} pushes.`,
                operation,
              }),
            ),
          onSome: Effect.succeed,
        }),
      ),
    expectTree: (tree, actions) => expectTreeEffect(tree, { actions, validator: state.validator }),
    settle: settle(state),
  };
};
