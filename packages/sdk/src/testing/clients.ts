import type { AnyBlockDef } from "#app/blockBase";
import type { HandlerClientFactories } from "#app/handlerClient";
import type { RuntimeAppClient } from "#client/types";
import type { ReintersectReplyContent } from "#types";
import type { ReferenceKey, TestPush } from "./pushTypes";
import type { Session, StoredBlock } from "./state";
import { Clock, Effect, HashMap, Option, Record, Ref, Runtime } from "effect";
import { getBlock, queryBlocks, updateBlocksWhere } from "./blockQueries";
import { asRecord, blockRecord, recordWithState, type StateRecord } from "./blockRecords";
import { encodeState, mergeState } from "./codec";
import { fakeInvocationOperations } from "./invocationClients";
import { fakeKnowledgeOperations } from "./knowledgeClients";
import { nextId, recordPush } from "./state";

interface StatePatch {
  readonly state: unknown;
  readonly expectedVersion?: number;
}

interface InsertInput {
  readonly conversationId?: string;
  readonly replyTo?: string;
  readonly circleId?: string;
  readonly props: unknown;
}

interface NotificationInput {
  readonly memberId: string;
  readonly text: string;
  readonly link?: string;
}

interface ReplyInput {
  readonly conversationId?: string;
  readonly replyTo?: string;
  readonly circleId?: string;
  readonly content: ReintersectReplyContent;
}

interface ReferencePushInput extends ReferenceKey {
  readonly fields: StateRecord;
  readonly version: number;
}

type Operation = (...args: Array<never>) => Effect.Effect<unknown, unknown>;

type Coverage = {
  readonly [G in keyof RuntimeAppClient<"effect">]: {
    readonly [M in keyof RuntimeAppClient<"effect">[G]]: Operation;
  };
};

const unstoredBlock = (block: AnyBlockDef, blockId: string): StoredBlock => ({
  def: block,
  id: blockId,
  props: {},
  state: {},
  revision: 1,
  tree: undefined,
  actions: {},
  final: undefined,
  creatorId: undefined,
  renders: 0,
  renderedAt: 0,
  stale: true,
});

interface ChangeStateOptions {
  readonly session: Session;
  readonly block: AnyBlockDef;
  readonly blockId: string;
  readonly patch: StatePatch;
  readonly next: (stored: StoredBlock) => Effect.Effect<StateRecord>;
}

const changeState = ({ block, blockId, next, patch, session }: ChangeStateOptions) =>
  Effect.gen(function* () {
    const now = yield* Clock.currentTimeMillis;
    const blocks = yield* Ref.get(session.state.blocks);

    return yield* Option.match(HashMap.get(blocks, blockId), {
      onNone: () =>
        Effect.succeed(recordWithState(unstoredBlock(block, blockId), now, patch.state)),
      onSome: (stored) =>
        Effect.flatMap(next(stored), (state) => {
          const changed = { ...stored, state, revision: stored.revision + 1, stale: true };

          return Ref.update(session.state.blocks, HashMap.set(blockId, changed)).pipe(
            Effect.zipRight(blockRecord(changed, now)),
          );
        }),
    });
  });

const record = <A, E>(session: Session, push: TestPush, result: Effect.Effect<A, E>) =>
  Effect.zipRight(recordPush(session.state, push), result);

const statePush =
  (operation: "blocks.update" | "blocks.replace") =>
  (session: Session) =>
  (block: AnyBlockDef, blockId: string, patch: StatePatch) =>
    record(
      session,
      {
        operation,
        blockId,
        type: block.type,
        state: asRecord(patch.state),
        expectedVersion: patch.expectedVersion,
      },
      changeState({
        session,
        block,
        blockId,
        patch,
        next: (stored) =>
          operation === "blocks.update"
            ? mergeState(stored.def, stored.state, patch.state)
            : encodeState(stored.def, patch.state),
      }),
    );

const insertBlock = (session: Session) => (block: AnyBlockDef, input: InsertInput) =>
  Effect.gen(function* () {
    const now = yield* Clock.currentTimeMillis;
    const id = yield* nextId(session.state, "blk");
    const stored: StoredBlock = {
      def: block,
      id,
      props: input.props,
      state: asRecord(block["~spec"].initialState),
      revision: 0,
      tree: undefined,
      actions: {},
      final: undefined,
      creatorId: undefined,
      renders: 0,
      renderedAt: now,
      stale: true,
    };

    yield* Ref.update(session.state.blocks, HashMap.set(id, stored));
    yield* recordPush(session.state, {
      operation: "blocks.insert",
      blockId: id,
      type: block.type,
      props: input.props,
      conversationId: input.conversationId,
      replyTo: input.replyTo,
      circleId: input.circleId,
    });
    return yield* blockRecord(stored, now);
  });

const fakeOperations = (session: Session) =>
  ({
    blocks: {
      insert: insertBlock(session),
      get: getBlock(session),
      query: queryBlocks(session),
      update: statePush("blocks.update")(session),
      updateWhere: updateBlocksWhere(session),
      replace: statePush("blocks.replace")(session),
      revalidate: (blockId: string) =>
        record(
          session,
          { operation: "blocks.revalidate", blockId },
          Ref.update(
            session.state.blocks,
            HashMap.modify(blockId, (stored) => ({ ...stored, stale: true })),
          ),
        ),
    },
    references: {
      revalidate: (reference: ReferenceKey) =>
        record(session, { operation: "references.revalidate", reference }, Effect.void),
      push: ({ fields, version, ...reference }: ReferencePushInput) =>
        record(
          session,
          { operation: "references.push", reference, fields, version },
          Effect.succeed({ applied: true, version }),
        ),
    },
    notifications: {
      send: ({ link, memberId, text }: NotificationInput) =>
        record(session, { operation: "notifications.send", memberId, text, link }, Effect.void),
    },
    replies: {
      create: ({ circleId, content, conversationId, replyTo }: ReplyInput) =>
        record(
          session,
          { operation: "replies.create", conversationId, replyTo, circleId, content },
          Effect.map(nextId(session.state, "reply"), (id) => ({ id })),
        ),
    },
    ...fakeInvocationOperations(session),
    ...fakeKnowledgeOperations(session),
  }) satisfies Coverage;

const promised =
  (runtime: Runtime.Runtime<never>) =>
  (operation: Operation) =>
  (...args: Array<never>) =>
    Promise.resolve(
      Runtime.runSync(runtime)(
        Effect.match(operation(...args), {
          onFailure: (error) => ({ data: null, error }),
          onSuccess: (data) => ({ data, error: null }),
        }),
      ),
    );

export const fakeClients = (
  session: Session,
  runtime: Runtime.Runtime<never>,
): HandlerClientFactories => {
  const fakes = fakeOperations(session);
  const operations: Readonly<Record<string, Readonly<Record<string, Operation>>>> = fakes;

  return {
    effect: () => operations,
    promise: () => Record.map(operations, (group) => Record.map(group, promised(runtime))),
    respond: (_session, input) => fakes.invocations.respond(input),
    update: (_session, input) => fakes.invocations.update(input),
  };
};
