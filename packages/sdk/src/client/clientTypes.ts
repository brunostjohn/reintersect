import type { Effect } from "effect";
import type { AnyApp } from "#app/appTypes";
import type { AnyBlockDef, BlockPatch, BlockReplacement } from "#app/blockBase";
import type { Scope } from "#app/catalogTypes";
import type { AppStreamEvent, AppStreamEventInput } from "#streamEvents";
import type { ReintersectResult } from "#types";
import type {
  ReintersectAppReplyCreateError,
  ReintersectAppStreamSendError,
  ReintersectBlocksGetError,
  ReintersectBlocksInsertError,
  ReintersectBlocksQueryError,
  ReintersectBlocksReplaceError,
  ReintersectBlocksRevalidateError,
  ReintersectBlocksUpdateError,
  ReintersectBlocksUpdateWhereError,
  ReintersectInvocationRespondError,
  ReintersectInvocationUpdateError,
  ReintersectMemoriesCreateError,
  ReintersectNotificationsSendError,
  ReintersectReferencesPushError,
  ReintersectReferencesRevalidateError,
  ReintersectSearchObjectsRemoveError,
  ReintersectSearchObjectsUpsertError,
} from "./errorTypes";
import type {
  AppBlock,
  AppBlockPage,
  AppReply,
  AppReplyInput,
  BlockInsertInput,
  BlockQueryInput,
  BlocksUpdated,
  BlockUpdateWhereInput,
  InvocationResponded,
  InvocationRespondInput,
  InvocationUpdated,
  InvocationUpdateInput,
  MemoryInput,
  NotificationInput,
  ReferencePushInput,
  ReferencePushResult,
  ReferenceTarget,
  SearchObject,
  SearchObjectInput,
} from "./inputTypes";

export type ClientFlavour = "promise" | "effect";

interface FlavouredCall<A, E> {
  readonly promise: Promise<ReintersectResult<A, E>>;
  readonly effect: Effect.Effect<A, E>;
}

export type ClientCall<F extends ClientFlavour, A, E> = FlavouredCall<A, E>[F];

export interface RequiresScope<S extends Scope> {
  readonly "~reintersect.requiresScope": S;
}

export interface BlockNotInApp<T extends string> {
  readonly "~reintersect.blockNotInApp": `Block "${T}" is not part of this app: add it with .addBlock() or list it in the piece's blocks`;
}

type Gated<S extends Scope, Granted extends Scope, Method> = [S] extends [Granted]
  ? Method
  : RequiresScope<S>;

type Available<T extends AnyBlockDef, Blocks extends AnyBlockDef> = T["type"] extends Blocks["type"]
  ? T
  : BlockNotInApp<T["type"]>;

export interface AppBlockClient<
  Granted extends Scope,
  Blocks extends AnyBlockDef,
  F extends ClientFlavour,
> {
  readonly insert: Gated<
    "blocks:write",
    Granted,
    <T extends AnyBlockDef>(
      block: Available<T, Blocks>,
      input: BlockInsertInput<T>,
    ) => ClientCall<F, AppBlock<T>, ReintersectBlocksInsertError>
  >;
  readonly get: <T extends AnyBlockDef>(
    block: Available<T, Blocks>,
    blockId: string,
  ) => ClientCall<F, AppBlock<T>, ReintersectBlocksGetError>;
  readonly update: Gated<
    "blocks:write",
    Granted,
    <T extends AnyBlockDef>(
      block: Available<T, Blocks>,
      blockId: string,
      patch: BlockPatch<T>,
    ) => ClientCall<F, AppBlock<T>, ReintersectBlocksUpdateError>
  >;
  readonly replace: Gated<
    "blocks:write",
    Granted,
    <T extends AnyBlockDef>(
      block: Available<T, Blocks>,
      blockId: string,
      next: BlockReplacement<T>,
    ) => ClientCall<F, AppBlock<T>, ReintersectBlocksReplaceError>
  >;
  readonly revalidate: (blockId: string) => ClientCall<F, void, ReintersectBlocksRevalidateError>;
  readonly query: <T extends AnyBlockDef>(
    block: Available<T, Blocks>,
    input: BlockQueryInput<T>,
  ) => ClientCall<F, AppBlockPage<T>, ReintersectBlocksQueryError>;
  readonly updateWhere: Gated<
    "blocks:write",
    Granted,
    <T extends AnyBlockDef>(
      block: Available<T, Blocks>,
      input: BlockUpdateWhereInput<T>,
    ) => ClientCall<F, BlocksUpdated, ReintersectBlocksUpdateWhereError>
  >;
}

export interface AppReferenceClient<
  Granted extends Scope,
  Kinds extends string,
  F extends ClientFlavour,
> {
  readonly push: Gated<
    "references:write",
    Granted,
    (
      input: ReferencePushInput<Kinds>,
    ) => ClientCall<F, ReferencePushResult, ReintersectReferencesPushError>
  >;
  readonly revalidate: Gated<
    "references:write",
    Granted,
    (target: ReferenceTarget<Kinds>) => ClientCall<F, void, ReintersectReferencesRevalidateError>
  >;
}

export interface AppSearchObjectClient<
  Granted extends Scope,
  Kinds extends string,
  F extends ClientFlavour,
> {
  readonly upsert: Gated<
    "search:write",
    Granted,
    (
      input: SearchObjectInput<Kinds>,
    ) => ClientCall<F, SearchObject, ReintersectSearchObjectsUpsertError>
  >;
  readonly remove: Gated<
    "search:write",
    Granted,
    (target: ReferenceTarget<Kinds>) => ClientCall<F, void, ReintersectSearchObjectsRemoveError>
  >;
}

export interface AppClient<
  Granted extends Scope,
  Blocks extends AnyBlockDef,
  Kinds extends string,
  F extends ClientFlavour,
> {
  readonly blocks: AppBlockClient<Granted, Blocks, F>;
  readonly references: AppReferenceClient<Granted, Kinds, F>;
  readonly notifications: {
    readonly send: Gated<
      "notifications:write",
      Granted,
      (input: NotificationInput) => ClientCall<F, void, ReintersectNotificationsSendError>
    >;
  };
  readonly replies: {
    readonly create: Gated<
      "replies:write",
      Granted,
      (input: AppReplyInput) => ClientCall<F, AppReply, ReintersectAppReplyCreateError>
    >;
  };
  readonly invocations: {
    readonly respond: (
      input: InvocationRespondInput<Blocks["type"]>,
    ) => ClientCall<F, InvocationResponded, ReintersectInvocationRespondError>;
    readonly update: (
      input: InvocationUpdateInput<Blocks["type"]>,
    ) => ClientCall<F, InvocationUpdated, ReintersectInvocationUpdateError>;
  };
  readonly streams: {
    readonly sendEvent: Gated<
      "replies:write",
      Granted,
      (input: AppStreamEventInput) => ClientCall<F, AppStreamEvent, ReintersectAppStreamSendError>
    >;
  };
  readonly searchObjects: AppSearchObjectClient<Granted, Kinds, F>;
  readonly memories: {
    readonly create: Gated<
      "memories:write",
      Granted,
      (input: MemoryInput) => ClientCall<F, void, ReintersectMemoriesCreateError>
    >;
  };
}

export type ScopedClient<Granted extends Scope, Blocks extends AnyBlockDef = never> = AppClient<
  Granted,
  Blocks,
  string,
  "promise"
>;

export type EffectScopedClient<
  Granted extends Scope,
  Blocks extends AnyBlockDef = never,
> = AppClient<Granted, Blocks, string, "effect">;

export type ReferenceKindsOf<A extends AnyApp> = A["~ids"] extends infer Id
  ? Id extends `reference:${infer Kind}`
    ? Kind
    : never
  : never;

export type ReintersectAppAsyncClient<A extends AnyApp> = AppClient<
  A["~scopes"],
  A["~blocks"],
  ReferenceKindsOf<A>,
  "promise"
>;

export type ReintersectAppEffectClient<A extends AnyApp> = AppClient<
  A["~scopes"],
  A["~blocks"],
  ReferenceKindsOf<A>,
  "effect"
>;
