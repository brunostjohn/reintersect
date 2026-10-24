import type { Duration, Effect, Option } from "effect";
import type {
  ConnectedToolCatalogUnavailableError,
  ConnectorCatalogFetchError,
} from "#services/connectedTools/catalogErrors";
import type {
  ComposioConnections,
  ConnectedToolsSearchActor,
} from "#services/connectedTools/catalogTypes";
import type {
  ComposioToolRef,
  ConnectedToolActor,
  ConnectedToolRef,
  ConnectedToolScope,
} from "#services/connectedTools/types";
import type { ConnectedToolNotFoundError } from "./errors";

export interface ComposioTarget {
  readonly scope: ConnectedToolScope | "no-auth";
  readonly userId: string;
  readonly connectedAccountId: Option.Option<string>;
}

export interface ComposioExecution {
  readonly slug: string;
  readonly version: string;
  readonly userId: string;
  readonly connectedAccountId: Option.Option<string>;
  readonly arguments: Readonly<Record<string, unknown>>;
  readonly timeout: Duration.Duration;
}

export interface ComposioRawResponse {
  readonly successful: boolean;
  readonly data: Readonly<Record<string, unknown>>;
  readonly error: string | null;
}

export interface ConnectedToolResponse {
  readonly successful: boolean;
  readonly data: unknown;
  readonly error: string | null;
}

export interface ComposioItemOutcome {
  readonly status: "succeeded" | "failed";
  readonly response: ConnectedToolResponse;
}

export type ComposioConnectionsRead = Effect.Effect<
  ComposioConnections,
  ConnectorCatalogFetchError
>;

export type ConnectionFailureReason = "unauthorized" | "forbidden" | "missing";

export interface ConnectionFailure {
  readonly actor: ConnectedToolActor;
  readonly toolkit: string;
  readonly scope: ConnectedToolScope;
  readonly connectedAccountId: string;
  readonly reason: ConnectionFailureReason;
}

export interface ConnectedToolExecuteCatalogService {
  readonly resolve: (
    slug: string,
    actor: ConnectedToolsSearchActor,
  ) => Effect.Effect<
    ConnectedToolRef,
    ConnectedToolNotFoundError | ConnectedToolCatalogUnavailableError
  >;
  readonly suggest: (
    slug: string,
    actor: ConnectedToolsSearchActor,
  ) => Effect.Effect<ReadonlyArray<string>>;
  readonly removeTool: (ref: ConnectedToolRef) => Effect.Effect<void>;
  readonly updateToolVersion: (ref: ComposioToolRef, version: string) => Effect.Effect<void>;
  readonly recordConnectionFailure: (failure: ConnectionFailure) => Effect.Effect<void>;
}
