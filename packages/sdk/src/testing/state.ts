import type { AnyBlockDef } from "#app/blockBase";
import type { DeliveryDedupe } from "#app/lifecycle";
import type { AppSpec } from "#app/specTypes";
import type { AnswerLog } from "./invocationTypes";
import type { TestPush } from "./pushTypes";
import type {
  ActionTable,
  BlockTree,
  FinalState,
  TestHostOptions,
  TestInstall,
  TestViewer,
  TreeValidator,
} from "./types";
import { Array, ConfigProvider, Effect, HashMap, Record, Ref } from "effect";
import { makeDeliveryDedupe } from "#app/lifecycle";
import { SIGNING_SECRET_VARIABLE } from "#app/needs";
import { DEFAULT_ACTOR, DEFAULT_INSTALL, TEST_SIGNING_SECRET } from "./defaults";

export interface StoredBlock {
  readonly def: AnyBlockDef;
  readonly id: string;
  readonly props: unknown;
  readonly state: Readonly<Record<string, unknown>>;
  readonly revision: number;
  readonly tree: BlockTree | undefined;
  readonly actions: ActionTable;
  readonly final: FinalState | undefined;
  readonly creatorId: string | undefined;
  readonly renders: number;
  readonly renderedAt: number;
  readonly stale: boolean;
}

export interface Vote {
  readonly blockId: string;
  readonly input: string;
  readonly memberId: string;
  readonly values: ReadonlyArray<string>;
}

export type ServiceProvider = <A, E>(effect: Effect.Effect<A, E>) => Effect.Effect<A, E>;

export interface HostState {
  readonly spec: AppSpec;
  readonly actor: TestViewer;
  readonly install: TestInstall;
  readonly config: Readonly<Record<string, unknown>> | undefined;
  readonly env: ConfigProvider.ConfigProvider;
  readonly locale: string;
  readonly timeZone: string;
  readonly validator: TreeValidator | undefined;
  readonly withServices: ServiceProvider;
  readonly dedupe: DeliveryDedupe;
  readonly blocks: Ref.Ref<HashMap.HashMap<string, StoredBlock>>;
  readonly votes: Ref.Ref<ReadonlyArray<Vote>>;
  readonly pushes: Ref.Ref<ReadonlyArray<TestPush>>;
  readonly sequence: Ref.Ref<number>;
  readonly pending: Ref.Ref<ReadonlyArray<PromiseLike<unknown>>>;
  readonly answers: Ref.Ref<HashMap.HashMap<string, AnswerLog>>;
}

export interface Session {
  readonly state: HostState;
  readonly actor: TestViewer;
}

export interface MakeHostStateOptions {
  readonly spec: AppSpec;
  readonly options: TestHostOptions;
  readonly withServices: ServiceProvider;
}

const envProvider = (env: Readonly<Record<string, string>>) =>
  ConfigProvider.fromMap(
    new Map([...Record.toEntries(env), [SIGNING_SECRET_VARIABLE, TEST_SIGNING_SECRET]]),
  );

export const makeHostState = ({ options, spec, withServices }: MakeHostStateOptions) =>
  Effect.gen(function* () {
    const dedupe = yield* makeDeliveryDedupe;
    const blocks = yield* Ref.make(HashMap.empty<string, StoredBlock>());
    const votes = yield* Ref.make<ReadonlyArray<Vote>>([]);
    const pushes = yield* Ref.make<ReadonlyArray<TestPush>>([]);
    const sequence = yield* Ref.make(0);
    const pending = yield* Ref.make<ReadonlyArray<PromiseLike<unknown>>>([]);
    const answers = yield* Ref.make(HashMap.empty<string, AnswerLog>());

    return {
      spec,
      actor: options.actor ?? DEFAULT_ACTOR,
      install: { ...DEFAULT_INSTALL, ...options.install },
      config: options.config,
      env: envProvider(options.env ?? {}),
      locale: options.locale ?? "en",
      timeZone: options.timeZone ?? "UTC",
      validator: options.validator,
      withServices,
      dedupe,
      blocks,
      votes,
      pushes,
      sequence,
      pending,
      answers,
    } satisfies HostState;
  });

export const nextId = (state: HostState, prefix: string) =>
  Effect.map(
    Ref.updateAndGet(state.sequence, (current) => current + 1),
    (n) => `${prefix}_${n}`,
  );

export const recordPush = (state: HostState, push: TestPush) =>
  Ref.update(state.pushes, Array.append(push));
