import type { HttpApiClient, HttpApiError, HttpClientError } from "@effect/platform";
import type { ReintersectApi } from "@reintersect/api";
import type { ReintersectDocumentRenderError } from "@reintersect/jsx";
import type { ConfigError, Effect, ParseResult } from "effect";
import type {
  ReintersectSdkAssetError,
  ReintersectSdkConfigurationError,
  ReintersectSdkTransportError,
} from "./errors";

type GeneratedClient = HttpApiClient.Client<
  (typeof ReintersectApi.groups)[string],
  HttpApiError.HttpApiDecodeError,
  never
>;

type TransportSourceError =
  | HttpApiError.HttpApiDecodeError
  | HttpClientError.HttpClientError
  | ParseResult.ParseError;

type EndpointError<Method> = Method extends (
  ...arguments_: infer _Arguments
) => Effect.Effect<unknown, infer Error, unknown>
  ? Exclude<Error, TransportSourceError> | ReintersectSdkTransportError
  : never;

/** Errors returned by `identity.whoami`. */
export type ReintersectIdentityWhoamiError = EndpointError<GeneratedClient["identity"]["whoami"]>;
/** Errors returned by `circles.list`. */
export type ReintersectCirclesListError = EndpointError<GeneratedClient["circles"]["list"]>;
/** Errors returned by `circles.get`. */
export type ReintersectCirclesGetError = EndpointError<GeneratedClient["circles"]["get"]>;
/** Errors returned by `conversations.list`. */
export type ReintersectConversationsListError = EndpointError<
  GeneratedClient["conversations"]["list"]
>;
/** Errors returned by `conversations.get`. */
export type ReintersectConversationsGetError = EndpointError<
  GeneratedClient["conversations"]["get"]
>;
/** Errors returned by `replies.list`. */
export type ReintersectRepliesListError = EndpointError<GeneratedClient["replies"]["list"]>;
/** Errors returned by `replies.listSubreplies`. */
export type ReintersectRepliesListSubrepliesError = EndpointError<
  GeneratedClient["replies"]["listSubreplies"]
>;
/** Errors returned by `replies.get`. */
export type ReintersectRepliesGetError = EndpointError<GeneratedClient["replies"]["get"]>;
/** Errors returned while fetching file metadata. */
export type ReintersectFilesGetError = EndpointError<GeneratedClient["files"]["get"]>;
/** Errors returned while uploading an asset embedded in JSX. */
export type ReintersectFilesUploadError =
  | EndpointError<GeneratedClient["files"]["upload"]>
  | ReintersectSdkAssetError;
/** Errors returned while downloading a file. */
export type ReintersectFilesDownloadError = ReintersectFilesGetError | ReintersectSdkTransportError;
/** Errors returned while rendering, uploading, or creating a reply. */
export type ReintersectRepliesCreateError =
  | EndpointError<GeneratedClient["replies"]["create"]>
  | ReintersectDocumentRenderError
  | ReintersectFilesUploadError;
/** Errors returned while rendering, uploading, or updating a reply. */
export type ReintersectRepliesUpdateError =
  | EndpointError<GeneratedClient["replies"]["update"]>
  | ReintersectDocumentRenderError
  | ReintersectFilesUploadError;

/** Errors that may occur while constructing an Effect client layer. */
export type ReintersectLayerError = ConfigError.ConfigError | ReintersectSdkConfigurationError;
