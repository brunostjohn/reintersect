import type { Duration } from "effect";
import type { ChoiceValues } from "#app/actionTypes";
import type { AnyApp } from "#app/appTypes";
import type { EventName, EventPayload } from "#app/catalogTypes";
import type { CommandNameOf, MessageActionIdOf, PushMatcher, ReferenceKindOf } from "./hostTypes";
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

type Blocks<A extends AnyApp> = A["~blocks"];

type ChoiceOf<B, K extends InputKeyOf<B>> = ChoiceValues<BlockInputsOf<B>[K]>;

export interface PromiseTestHost<A extends AnyApp = AnyApp> {
  readonly actor: TestViewer;
  readonly as: (viewer: TestViewer) => PromiseTestHost<A>;
  readonly now: () => Promise<Date>;
  readonly advance: (duration: Duration.DurationInput) => Promise<void>;
  readonly render: <B extends Blocks<A>>(
    block: B,
    props: B["~props"],
    state?: B["~state"],
  ) => Promise<TestBlock<B>>;
  readonly insert: <B extends Blocks<A>>(
    block: B,
    props: B["~props"],
    options?: InsertOptions,
  ) => Promise<TestBlock<B>>;
  readonly act: <B extends Blocks<A>, K extends ActionKeyOf<B>>(
    block: TestBlock<B>,
    action: K,
    ...rest: ActArguments<BlockActionsOf<B>[K]>
  ) => Promise<ActResult<B>>;
  readonly press: <B extends Blocks<A>>(
    block: TestBlock<B>,
    label: string,
    input?: Readonly<Record<string, unknown>>,
  ) => Promise<ActResult<B>>;
  readonly vote: <B extends Blocks<A>, K extends InputKeyOf<B>>(
    block: TestBlock<B>,
    input: K,
    value: VoteValue<B, K>,
  ) => Promise<TestBlock<B>>;
  readonly tallies: <B extends Blocks<A>>(block: TestBlock<B>) => Promise<BlockTallies<B>>;
  readonly voters: <B extends Blocks<A>, K extends InputKeyOf<B>>(
    block: TestBlock<B>,
    input: K,
    value: ChoiceOf<B, K>,
  ) => Promise<ReadonlyArray<string>>;
  readonly view: <B extends Blocks<A>>(block: TestBlock<B>) => Promise<TestBlock<B>>;
  readonly visible: <B extends Blocks<A>>(block: TestBlock<B>) => Promise<BlockTree>;
  readonly block: (blockId: string) => Promise<TestBlock<Blocks<A>>>;
  readonly reopen: <B extends Blocks<A>>(block: TestBlock<B>) => Promise<TestBlock<B>>;
  readonly search: <B extends Blocks<A>, K extends ActionKeyOf<B>>(
    block: TestBlock<B>,
    action: K,
    query: string,
  ) => Promise<ReadonlyArray<SelectOptionHit>>;
  readonly resolveReference: (url: string) => Promise<ResolvedReference>;
  readonly searchReferences: (
    kind: ReferenceKindOf<A>,
    query: string,
    limit?: number,
  ) => Promise<ReadonlyArray<ReferenceSearchHit>>;
  readonly runMessageAction: (
    id: MessageActionIdOf<A>,
    message: TestMessage,
    options?: TestMessageActionOptions,
  ) => Promise<InvocationOutcome>;
  readonly runCommand: (
    name: CommandNameOf<A>,
    options?: TestCommandOptions,
    invocation?: TestInvocationOptions,
  ) => Promise<InvocationOutcome>;
  readonly emit: <N extends EventName>(
    event: N,
    data: EventPayload<N>,
    options?: EmitOptions,
  ) => Promise<EventOutcome>;
  readonly answersOf: (interactionToken: string) => Promise<TestAnswers>;
  readonly expectProgression: (
    interactionToken: string,
    steps: ReadonlyArray<AnswerMatcher>,
  ) => Promise<TestAnswers>;
  readonly pushes: () => Promise<ReadonlyArray<TestPush>>;
  readonly pushesOf: <O extends PushOperation>(operation: O) => Promise<ReadonlyArray<PushOf<O>>>;
  readonly expectPushed: <O extends PushOperation>(
    operation: O,
    match?: PushMatcher<O>,
  ) => Promise<PushOf<O>>;
  readonly expectTree: (tree: unknown, actions?: ActionTable) => Promise<BlockTree>;
  readonly settle: () => Promise<void>;
  readonly dispose: () => Promise<void>;
}
