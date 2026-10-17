import type { HttpApiClient, HttpApiError, HttpClientError } from "@effect/platform";
import type { ReintersectAppApi } from "@reintersect/api/apps";
import type { ReintersectDocumentRenderError } from "@reintersect/jsx";
import type { Effect, ParseResult } from "effect";
import type { InstallTokenFailure } from "#app/handlerClient";
import type { ReintersectSdkInvalidInputError, ReintersectSdkTransportError } from "#errors";

type GeneratedAppClient = HttpApiClient.Client<
  (typeof ReintersectAppApi.groups)[string],
  HttpApiError.HttpApiDecodeError,
  never
>;

type TransportSourceError =
  | HttpApiError.HttpApiDecodeError
  | HttpClientError.HttpClientError
  | ParseResult.ParseError;

type AppEndpointError<Method> = Method extends (
  ...arguments_: infer _Arguments
) => Effect.Effect<unknown, infer Error, unknown>
  ? Exclude<Error, TransportSourceError> | ReintersectSdkTransportError | InstallTokenFailure
  : never;

type Blocks = GeneratedAppClient["blocks"];
type References = GeneratedAppClient["references"];
type SearchObjects = GeneratedAppClient["searchObjects"];

export type ReintersectBlocksInsertError = AppEndpointError<Blocks["insert"]>;
export type ReintersectBlocksGetError = AppEndpointError<Blocks["get"]>;
export type ReintersectBlocksUpdateError = AppEndpointError<Blocks["update"]>;
export type ReintersectBlocksReplaceError = AppEndpointError<Blocks["replaceState"]>;
export type ReintersectBlocksRevalidateError = AppEndpointError<Blocks["revalidate"]>;
export type ReintersectBlocksQueryError = AppEndpointError<Blocks["query"]>;
export type ReintersectBlocksUpdateWhereError = AppEndpointError<Blocks["updateWhere"]>;
export type ReintersectReferencesPushError = AppEndpointError<References["push"]>;
export type ReintersectReferencesRevalidateError = AppEndpointError<References["revalidate"]>;
export type ReintersectNotificationsSendError = AppEndpointError<
  GeneratedAppClient["notifications"]["send"]
>;
export type ReintersectSearchObjectsUpsertError = AppEndpointError<SearchObjects["upsert"]>;
export type ReintersectSearchObjectsRemoveError = AppEndpointError<SearchObjects["remove"]>;
export type ReintersectMemoriesCreateError = AppEndpointError<
  GeneratedAppClient["memories"]["create"]
>;
export type ReintersectAppReplyCreateError =
  | AppEndpointError<GeneratedAppClient["replies"]["create"]>
  | ReintersectDocumentRenderError;
export type ReintersectInvocationRespondError =
  | AppEndpointError<GeneratedAppClient["invocations"]["respond"]>
  | ReintersectDocumentRenderError;
export type ReintersectInvocationUpdateError =
  | AppEndpointError<GeneratedAppClient["invocations"]["update"]>
  | ReintersectDocumentRenderError;
export type ReintersectAppStreamSendError =
  | AppEndpointError<GeneratedAppClient["streams"]["sendEvent"]>
  | ReintersectDocumentRenderError;
export type ReintersectPayloadRenderError =
  | ReintersectDocumentRenderError
  | ReintersectSdkInvalidInputError;
