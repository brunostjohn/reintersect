import { ReintersectApiInvalidRequestError } from "@api/errors/request";
import {
  ReintersectApiCirclesGetError,
  ReintersectApiCirclesListError,
  ReintersectApiConversationsGetError,
  ReintersectApiConversationsListError,
  ReintersectApiFilesGetError,
  ReintersectApiFilesUploadError,
  ReintersectApiIdentityWhoamiError,
  ReintersectApiRepliesCreateError,
  ReintersectApiRepliesGetError,
  ReintersectApiRepliesListError,
  ReintersectApiRepliesListSubrepliesError,
  ReintersectApiRepliesUpdateError,
} from "@api/errors/types";
import {
  ReintersectCirclePageSchema,
  ReintersectCircleSchema,
  ReintersectConversationPageSchema,
  ReintersectConversationSchema,
  ReintersectFileSchema,
  ReintersectFileUploadSchema,
  ReintersectIdentitySchema,
  ReintersectReplyPageSchema,
  ReintersectReplySchema,
} from "@api/schemas/dtos";
import {
  ReintersectCirclePathSchema,
  ReintersectConversationPathSchema,
  ReintersectCreateReplyPayloadSchema,
  ReintersectFilePathSchema,
  ReintersectFileUploadPayloadSchema,
  ReintersectListUrlParamsSchema,
  ReintersectReplyPathSchema,
  ReintersectUpdateReplyPayloadSchema,
} from "@api/schemas/requests";
import { HttpApi, HttpApiEndpoint, HttpApiGroup } from "@effect/platform";
import { ReintersectApiReadMiddleware, ReintersectApiWriteMiddleware } from "./server";

export const ReintersectIdentityApi = HttpApiGroup.make("identity").add(
  HttpApiEndpoint.get("whoami", "/v0/identity/whoami")
    .addSuccess(ReintersectIdentitySchema)
    .addError(ReintersectApiIdentityWhoamiError)
    .middleware(ReintersectApiReadMiddleware),
);

export const ReintersectCirclesApi = HttpApiGroup.make("circles")
  .add(
    HttpApiEndpoint.get("list", "/v0/circles")
      .setUrlParams(ReintersectListUrlParamsSchema)
      .addSuccess(ReintersectCirclePageSchema)
      .addError(ReintersectApiCirclesListError)
      .middleware(ReintersectApiReadMiddleware),
  )
  .add(
    HttpApiEndpoint.get("get", "/v0/circles/:slug")
      .setPath(ReintersectCirclePathSchema)
      .addSuccess(ReintersectCircleSchema)
      .addError(ReintersectApiCirclesGetError)
      .middleware(ReintersectApiReadMiddleware),
  );

export const ReintersectConversationsApi = HttpApiGroup.make("conversations")
  .add(
    HttpApiEndpoint.get("list", "/v0/circles/:slug/conversations")
      .setPath(ReintersectCirclePathSchema)
      .setUrlParams(ReintersectListUrlParamsSchema)
      .addSuccess(ReintersectConversationPageSchema)
      .addError(ReintersectApiConversationsListError)
      .middleware(ReintersectApiReadMiddleware),
  )
  .add(
    HttpApiEndpoint.get("get", "/v0/conversations/:conversationId")
      .setPath(ReintersectConversationPathSchema)
      .addSuccess(ReintersectConversationSchema)
      .addError(ReintersectApiConversationsGetError)
      .middleware(ReintersectApiReadMiddleware),
  );

export const ReintersectRepliesApi = HttpApiGroup.make("replies")
  .add(
    HttpApiEndpoint.get("list", "/v0/conversations/:conversationId/replies")
      .setPath(ReintersectConversationPathSchema)
      .setUrlParams(ReintersectListUrlParamsSchema)
      .addSuccess(ReintersectReplyPageSchema)
      .addError(ReintersectApiRepliesListError)
      .middleware(ReintersectApiReadMiddleware),
  )
  .add(
    HttpApiEndpoint.get("listSubreplies", "/v0/replies/:replyId/subreplies")
      .setPath(ReintersectReplyPathSchema)
      .setUrlParams(ReintersectListUrlParamsSchema)
      .addSuccess(ReintersectReplyPageSchema)
      .addError(ReintersectApiRepliesListSubrepliesError)
      .middleware(ReintersectApiReadMiddleware),
  )
  .add(
    HttpApiEndpoint.get("get", "/v0/replies/:replyId")
      .setPath(ReintersectReplyPathSchema)
      .addSuccess(ReintersectReplySchema)
      .addError(ReintersectApiRepliesGetError)
      .middleware(ReintersectApiReadMiddleware),
  )
  .add(
    HttpApiEndpoint.post("create", "/v0/conversations/:conversationId/replies")
      .setPath(ReintersectConversationPathSchema)
      .setPayload(ReintersectCreateReplyPayloadSchema)
      .addSuccess(ReintersectReplySchema)
      .addError(ReintersectApiRepliesCreateError)
      .middleware(ReintersectApiWriteMiddleware),
  )
  .add(
    HttpApiEndpoint.patch("update", "/v0/replies/:replyId")
      .setPath(ReintersectReplyPathSchema)
      .setPayload(ReintersectUpdateReplyPayloadSchema)
      .addSuccess(ReintersectReplySchema)
      .addError(ReintersectApiRepliesUpdateError)
      .middleware(ReintersectApiWriteMiddleware),
  );

export const ReintersectFilesApi = HttpApiGroup.make("files")
  .add(
    HttpApiEndpoint.post("upload", "/v0/files/upload")
      .setPayload(ReintersectFileUploadPayloadSchema)
      .addSuccess(ReintersectFileUploadSchema)
      .addError(ReintersectApiFilesUploadError)
      .middleware(ReintersectApiWriteMiddleware),
  )
  .add(
    HttpApiEndpoint.get("get", "/v0/files/:fileId")
      .setPath(ReintersectFilePathSchema)
      .addSuccess(ReintersectFileSchema)
      .addError(ReintersectApiFilesGetError)
      .middleware(ReintersectApiReadMiddleware),
  );

export const ReintersectApi = HttpApi.make("ReintersectApi")
  .add(ReintersectIdentityApi)
  .add(ReintersectCirclesApi)
  .add(ReintersectConversationsApi)
  .add(ReintersectRepliesApi)
  .add(ReintersectFilesApi)
  .addError(ReintersectApiInvalidRequestError);
