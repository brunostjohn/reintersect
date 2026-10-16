import type { HttpClientRequest } from "@effect/platform";
import type { Duration, Redacted, Schema } from "effect";
import type { HexclaveOperation } from "./errors";

export interface HexclaveSession {
  readonly accessToken: Redacted.Redacted<string>;
  readonly sessionId: string;
  readonly userId: string;
  readonly isNewUser: boolean;
}

export interface HexclaveQueryOptions<A, I> {
  readonly sql: string;
  readonly row: Schema.Schema<A, I>;
  readonly params?: Readonly<Record<string, unknown>>;
  readonly timeout?: Duration.DurationInput;
}

export interface HexclaveQueryResult<A> {
  readonly rows: ReadonlyArray<A>;
  readonly queryId: string;
}

export interface HexclaveSendOptions<A, I> {
  readonly operation: HexclaveOperation;
  readonly request: HttpClientRequest.HttpClientRequest;
  readonly schema: Schema.Schema<A, I>;
  readonly timeout: Duration.DurationInput;
}
