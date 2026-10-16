import type { Effect } from "effect";
import type { ChoiceValues } from "#app/actionTypes";
import type { AnyApp } from "#app/appTypes";
import type { EventName, EventPayload } from "#app/catalogTypes";
import type {
  ReintersectTestBlockFailure,
  ReintersectTestBlockMissingError,
  ReintersectTestControlMissingError,
  ReintersectTestDeliveryError,
  ReintersectTestDeliveryFailure,
  ReintersectTestInputInvalidError,
  ReintersectTestProgressionError,
  ReintersectTestPushMissingError,
  ReintersectTestReferenceUnmatchedError,
  ReintersectTestReopenRefusedError,
  ReintersectTestTreeInvalidError,
} from "./errors";
import type {
  AnswerMatcher,
  InvocationOutcome,
  TestAnswers,
  TestCommandOptions,
  TestInvocationOptions,
  TestMessageActionOptions,
} from "./invocationTypes";
import type { PushOf, PushOperation, TestPush } from "./pushTypes";
import type {
  ActArguments,
  ActionKeyOf,
  ActionTable,
  ActResult,
  BlockActionsOf,
  BlockInputsOf,
  BlockTallies,
  BlockTree,
  EmitOptions,
  EventOutcome,
  InputKeyOf,
  InsertOptions,
  ReferenceSearchHit,
  ResolvedReference,
  SelectOptionHit,
  TestBlock,
  TestMessage,
  TestViewer,
  VoteValue,
} from "./types";

type Suffix<Ids, Prefix extends string> = Ids extends `${Prefix}:${infer Rest}` ? Rest : never;

export type ReferenceKindOf<A extends AnyApp> = Suffix<A["~ids"], "reference">;

export type MessageActionIdOf<A extends AnyApp> = Suffix<A["~ids"], "messageAction">;

export type CommandNameOf<A extends AnyApp> = Suffix<A["~ids"], "command">;

type Blocks<A extends AnyApp> = A["~blocks"];

type ChoiceOf<B, K extends InputKeyOf<B>> = ChoiceValues<BlockInputsOf<B>[K]>;

export type PushMatcher<O extends PushOperation> = (push: PushOf<O>) => boolean;

export interface ReintersectTestHostApi<A extends AnyApp = AnyApp> {
  readonly actor: TestViewer;
  readonly as: (viewer: TestViewer) => ReintersectTestHostApi<A>;
  readonly render: <B extends Blocks<A>>(
    block: B,
    props: B["~props"],
    state?: B["~state"],
  ) => Effect.Effect<TestBlock<B>, ReintersectTestDeliveryFailure>;
  readonly insert: <B extends Blocks<A>>(
    block: B,
    props: B["~props"],
    options?: InsertOptions,
  ) => Effect.Effect<TestBlock<B>, ReintersectTestDeliveryFailure>;
  readonly act: <B extends Blocks<A>, K extends ActionKeyOf<B>>(
    block: TestBlock<B>,
    action: K,
    ...rest: ActArguments<BlockActionsOf<B>[K]>
  ) => Effect.Effect<ActResult<B>, ReintersectTestBlockFailure>;
  readonly press: <B extends Blocks<A>>(
    block: TestBlock<B>,
    label: string,
    input?: Readonly<Record<string, unknown>>,
  ) => Effect.Effect<
    ActResult<B>,
    ReintersectTestBlockFailure | ReintersectTestControlMissingError
  >;
  readonly vote: <B extends Blocks<A>, K extends InputKeyOf<B>>(
    block: TestBlock<B>,
    input: K,
    value: VoteValue<B, K>,
  ) => Effect.Effect<TestBlock<B>, ReintersectTestBlockFailure | ReintersectTestInputInvalidError>;
  readonly tallies: <B extends Blocks<A>>(
    block: TestBlock<B>,
  ) => Effect.Effect<BlockTallies<B>, ReintersectTestBlockMissingError>;
  readonly voters: <B extends Blocks<A>, K extends InputKeyOf<B>>(
    block: TestBlock<B>,
    input: K,
    value: ChoiceOf<B, K>,
  ) => Effect.Effect<
    ReadonlyArray<string>,
    ReintersectTestBlockMissingError | ReintersectTestInputInvalidError
  >;
  readonly view: <B extends Blocks<A>>(
    block: TestBlock<B>,
  ) => Effect.Effect<
    TestBlock<B>,
    ReintersectTestBlockMissingError | ReintersectTestDeliveryFailure
  >;
  readonly visible: <B extends Blocks<A>>(
    block: TestBlock<B>,
  ) => Effect.Effect<BlockTree, ReintersectTestBlockMissingError | ReintersectTestDeliveryFailure>;
  readonly block: (
    blockId: string,
  ) => Effect.Effect<
    TestBlock<Blocks<A>>,
    ReintersectTestBlockMissingError | ReintersectTestDeliveryFailure
  >;
  readonly reopen: <B extends Blocks<A>>(
    block: TestBlock<B>,
  ) => Effect.Effect<
    TestBlock<B>,
    | ReintersectTestBlockMissingError
    | ReintersectTestDeliveryFailure
    | ReintersectTestReopenRefusedError
  >;
  readonly search: <B extends Blocks<A>, K extends ActionKeyOf<B>>(
    block: TestBlock<B>,
    action: K,
    query: string,
  ) => Effect.Effect<ReadonlyArray<SelectOptionHit>, ReintersectTestBlockFailure>;
  readonly resolveReference: (
    url: string,
  ) => Effect.Effect<
    ResolvedReference,
    ReintersectTestDeliveryFailure | ReintersectTestReferenceUnmatchedError
  >;
  readonly searchReferences: (
    kind: ReferenceKindOf<A>,
    query: string,
    limit?: number,
  ) => Effect.Effect<ReadonlyArray<ReferenceSearchHit>, ReintersectTestDeliveryError>;
  readonly runMessageAction: (
    id: MessageActionIdOf<A>,
    message: TestMessage,
    options?: TestMessageActionOptions,
  ) => Effect.Effect<InvocationOutcome, ReintersectTestDeliveryError>;
  readonly runCommand: (
    name: CommandNameOf<A>,
    options?: TestCommandOptions,
    invocation?: TestInvocationOptions,
  ) => Effect.Effect<InvocationOutcome, ReintersectTestDeliveryError>;
  readonly emit: <N extends EventName>(
    event: N,
    data: EventPayload<N>,
    options?: EmitOptions,
  ) => Effect.Effect<EventOutcome, ReintersectTestDeliveryError>;
  readonly answersOf: (interactionToken: string) => Effect.Effect<TestAnswers>;
  readonly expectProgression: (
    interactionToken: string,
    steps: ReadonlyArray<AnswerMatcher>,
  ) => Effect.Effect<TestAnswers, ReintersectTestProgressionError>;
  readonly pushes: Effect.Effect<ReadonlyArray<TestPush>>;
  readonly pushesOf: <O extends PushOperation>(
    operation: O,
  ) => Effect.Effect<ReadonlyArray<PushOf<O>>>;
  readonly expectPushed: <O extends PushOperation>(
    operation: O,
    match?: PushMatcher<O>,
  ) => Effect.Effect<PushOf<O>, ReintersectTestPushMissingError>;
  readonly expectTree: (
    tree: unknown,
    actions?: ActionTable,
  ) => Effect.Effect<BlockTree, ReintersectTestTreeInvalidError>;
  readonly settle: Effect.Effect<void>;
}
