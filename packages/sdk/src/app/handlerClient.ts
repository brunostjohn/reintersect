import type { ReintersectApiRateLimitExceededError } from "@reintersect/api";
import type {
  ReintersectAppInstallNotFoundError,
  ReintersectAppInstallRevokedError,
} from "@reintersect/api/apps";
import type { InvocationRespondPayload, InvocationUpdatePayload } from "#client/inputTypes";
import type { ReintersectAppConfigurationError, ReintersectAppInstallTokenError } from "./errors";
import { Context, Data, type Effect, type Redacted } from "effect";
import {
  makeEffectHandlerClient,
  makeHandlerClient,
  respondWithSession,
  updateWithSession,
} from "#client/handler";

export interface InstallAccessToken {
  readonly token: Redacted.Redacted<string>;
  readonly expiresAt: Date;
}

export type InstallTokenFailure =
  | ReintersectAppInstallTokenError
  | ReintersectAppConfigurationError
  | ReintersectAppInstallNotFoundError
  | ReintersectAppInstallRevokedError
  | ReintersectApiRateLimitExceededError;

export type InstallAuth = Data.TaggedEnum<{
  Delivery: InstallAccessToken;
  ClientCredentials: {
    readonly accessToken: Effect.Effect<InstallAccessToken, InstallTokenFailure>;
    readonly invalidate: Effect.Effect<void>;
  };
  Hosted: Record<never, never>;
}>;

export const InstallAuth = Data.taggedEnum<InstallAuth>();

export interface InteractionGrant {
  readonly blockId: string;
  readonly token: Redacted.Redacted<string>;
}

export interface InstallSession {
  readonly installId: string;
  readonly baseUrl: string;
  readonly auth: InstallAuth;
  readonly interaction?: InteractionGrant;
}

export interface HandlerClientFactories {
  readonly promise: (session: InstallSession) => unknown;
  readonly effect: (session: InstallSession) => unknown;
  readonly respond: (
    session: InstallSession,
    input: InvocationRespondPayload,
  ) => Effect.Effect<unknown, unknown>;
  readonly update: (
    session: InstallSession,
    input: InvocationUpdatePayload,
  ) => Effect.Effect<unknown, unknown>;
}

export { makeEffectHandlerClient, makeHandlerClient, respondWithSession, updateWithSession };

export class HandlerClients extends Context.Reference<HandlerClients>()(
  "@reintersect/sdk/HandlerClients",
  {
    defaultValue: (): HandlerClientFactories => ({
      promise: makeHandlerClient,
      effect: makeEffectHandlerClient,
      respond: respondWithSession,
      update: updateWithSession,
    }),
  },
) {}
