import type { AnyApp } from "#app/appTypes";
import type { ReintersectAppEffectClientOptions } from "./types";
import { HttpClient } from "@effect/platform";
import { Effect } from "effect";
import { makeAppClient, typedClient } from "./core";
import { renderPayloadWith } from "./documents";
import { resolveAppClientContext } from "./options";

export type { AppStreamEvent, AppStreamEventInput, AppStreamPersona } from "#streamEvents";
export type { RenderPayloadOptions } from "./documents";
export type {
  AppBlock,
  AppBlockPage,
  AppReply,
  AppReplyInput,
  BlockInsertInput,
  BlockNotInApp,
  BlockQueryInput,
  BlocksUpdated,
  BlockTarget,
  BlockUpdateWhereInput,
  InvocationResponded,
  InvocationRespondInput,
  InvocationUpdated,
  InvocationUpdateInput,
  MemoryInput,
  NotificationInput,
  ReferenceFields,
  ReferencePushInput,
  ReferencePushResult,
  ReferenceTarget,
  ReintersectAppClientCredentials,
  ReintersectAppEffectClient,
  ReintersectAppEffectClientOptions,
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
  ReintersectPayloadRenderError,
  ReintersectReferencesPushError,
  ReintersectReferencesRevalidateError,
  ReintersectSearchObjectsRemoveError,
  ReintersectSearchObjectsUpsertError,
  RequiresScope,
  SearchObject,
  SearchObjectInput,
  SearchObjectVisibility,
  StateMatch,
} from "./types";
export { ReintersectAppTransport } from "./auth";
export * from "./errors";

const make = <A extends AnyApp>(_app: A, options: ReintersectAppEffectClientOptions) =>
  Effect.gen(function* () {
    const httpClient = yield* HttpClient.HttpClient;

    const context = yield* resolveAppClientContext({
      options,
      family: "effect",
      http: Effect.succeed(httpClient),
    });

    return typedClient<A, "effect">(makeAppClient(context));
  });

export interface ReintersectAppClient {
  readonly make: typeof make;
}

export const ReintersectAppClient: ReintersectAppClient = { make };

export const renderPayload = renderPayloadWith("effect");
