import type { HttpClient } from "@effect/platform";
import type { ReintersectRenderFamily } from "@reintersect/jsx/internal";
import type { Effect, Redacted } from "effect";
import type { AnyBlockDef, BlockPatch, BlockReplacement } from "#app/blockBase";
import type { Scope } from "#app/catalogTypes";
import type { InstallTokenFailure } from "#app/handlerClient";
import type { ReintersectFetch } from "#types";
import type {
  AppClient,
  AppReferenceClient,
  AppSearchObjectClient,
  ClientCall,
  ClientFlavour,
} from "./clientTypes";
import type {
  ReintersectBlocksGetError,
  ReintersectBlocksInsertError,
  ReintersectBlocksQueryError,
  ReintersectBlocksReplaceError,
  ReintersectBlocksRevalidateError,
  ReintersectBlocksUpdateError,
  ReintersectBlocksUpdateWhereError,
  ReintersectInvocationRespondError,
  ReintersectInvocationUpdateError,
} from "./errorTypes";
import type {
  AppBlock,
  AppBlockPage,
  BlockInsertInput,
  BlockQueryInput,
  BlocksUpdated,
  BlockUpdateWhereInput,
  InvocationResponded,
  InvocationRespondPayload,
  InvocationUpdated,
  InvocationUpdatePayload,
} from "./inputTypes";

export type * from "./clientTypes";
export type * from "./errorTypes";
export type * from "./inputTypes";

export type SecretInput = string | Redacted.Redacted<string>;

export interface ReintersectAppClientCredentials {
  readonly clientId: string;
  readonly clientSecret: SecretInput;
}

export interface ReintersectAppTokenAuth {
  readonly token: SecretInput;
}

export interface ReintersectAppInstallAuth {
  readonly installId: string;
  readonly clientCredentials?: ReintersectAppClientCredentials;
}

export type ReintersectAppEffectClientOptions = (
  | ReintersectAppTokenAuth
  | ReintersectAppInstallAuth
) & { readonly baseUrl?: string | URL };

export type ReintersectAppClientOptions = ReintersectAppEffectClientOptions & {
  readonly fetch?: ReintersectFetch;
};

export interface AuthTarget {
  readonly blockId?: string;
}

export type AuthHeaders = Readonly<Record<string, string>>;

export type Authorize = (target: AuthTarget) => Effect.Effect<AuthHeaders, InstallTokenFailure>;

export interface AppClientContext {
  readonly baseUrl: string;
  readonly family: ReintersectRenderFamily;
  readonly authorize: Authorize;
  readonly rejected: (target: AuthTarget) => Effect.Effect<void>;
  readonly http: Effect.Effect<HttpClient.HttpClient>;
}

export interface RuntimeBlockClient<F extends ClientFlavour> {
  readonly insert: <T extends AnyBlockDef>(
    block: T,
    input: BlockInsertInput<T>,
  ) => ClientCall<F, AppBlock<T>, ReintersectBlocksInsertError>;
  readonly get: <T extends AnyBlockDef>(
    block: T,
    blockId: string,
  ) => ClientCall<F, AppBlock<T>, ReintersectBlocksGetError>;
  readonly update: <T extends AnyBlockDef>(
    block: T,
    blockId: string,
    patch: BlockPatch<T>,
  ) => ClientCall<F, AppBlock<T>, ReintersectBlocksUpdateError>;
  readonly replace: <T extends AnyBlockDef>(
    block: T,
    blockId: string,
    next: BlockReplacement<T>,
  ) => ClientCall<F, AppBlock<T>, ReintersectBlocksReplaceError>;
  readonly revalidate: (blockId: string) => ClientCall<F, void, ReintersectBlocksRevalidateError>;
  readonly query: <T extends AnyBlockDef>(
    block: T,
    input: BlockQueryInput<T>,
  ) => ClientCall<F, AppBlockPage<T>, ReintersectBlocksQueryError>;
  readonly updateWhere: <T extends AnyBlockDef>(
    block: T,
    input: BlockUpdateWhereInput<T>,
  ) => ClientCall<F, BlocksUpdated, ReintersectBlocksUpdateWhereError>;
}

type GrantedClient<F extends ClientFlavour> = AppClient<Scope, AnyBlockDef, string, F>;

export interface RuntimeAppClient<F extends ClientFlavour> {
  readonly blocks: RuntimeBlockClient<F>;
  readonly references: AppReferenceClient<Scope, string, F>;
  readonly notifications: GrantedClient<F>["notifications"];
  readonly replies: GrantedClient<F>["replies"];
  readonly invocations: {
    readonly respond: (
      input: InvocationRespondPayload,
    ) => ClientCall<F, InvocationResponded, ReintersectInvocationRespondError>;
    readonly update: (
      input: InvocationUpdatePayload,
    ) => ClientCall<F, InvocationUpdated, ReintersectInvocationUpdateError>;
  };
  readonly streams: GrantedClient<F>["streams"];
  readonly searchObjects: AppSearchObjectClient<Scope, string, F>;
  readonly memories: GrantedClient<F>["memories"];
}
