import type { AgentUIMessage } from "@reintersect/background-jobs/ai";
import {
  HttpApi,
  HttpApiEndpoint,
  HttpApiError,
  HttpApiGroup,
  HttpApiSchema,
  Multipart,
} from "@effect/platform";
import { ClientToolResultSchema } from "@reintersect/background-jobs/ai/clientTools";
import { SandboxWakeResponse } from "@reintersect/effect/codingTerminal";
import {
  AnotherCallLiveError,
  AssertionError,
  BadRequestError,
  CallAccessDeniedError,
  CallChatClosedError,
  CallChatMessageInvalidError,
  CallChatMessageNotFoundError,
  CallChatReactionInvalidError,
  CallGuestNameInvalidError,
  CallGuestUnauthorizedError,
  CallLinkInvalidError,
  CallLiveItemNotFoundError,
  CallLiveItemRefusedError,
  CallNotFoundError,
  CallNotJoinableError,
  CallNudgeAlreadySentError,
  CallNudgeTargetInvalidError,
  CallOffRecordRefusedError,
  CallRecapNotDeletableError,
  CallRecapUnavailableError,
  CallRsvpAttendeeNotFoundError,
  CallRsvpCalendarUnavailableError,
  CallRsvpClosedError,
  CallRsvpPayloadError,
  CallRsvpResponse,
  CallRsvpSignatureError,
  CallsConfigurationError,
  GenericError,
  InvalidTiptapContentError,
  MeilisearchError,
  ModelCredentialsMissingError,
  ModelNotAvailableError,
  NotAllowedError,
  NotFoundError,
  PosthogError,
  RateLimitError,
  ReasoningEffortUnsupportedError,
  RedisError,
  S3Error,
  WebhookPayloadError,
  WebhookSignatureError,
} from "@reintersect/effect/errors";
import {
  CallChatCustomEmoji,
  CallChatReactionEmoji,
  CallChatReactionSummary,
  CallLiveSchema,
  CallRelationshipsSchema,
  CircleRelationshipsQuerySchema,
  CircleRelationshipsSchema,
  Cuid2Schema,
  ModelProviderSchema,
  ReasoningEffort,
  UlidSchema,
  ValidUIMessage,
} from "@reintersect/effect/schema";
import { ScreenStudioShareIdSchema } from "@reintersect/effect/schema/embeds";
import { PublicRecapResponseSchema, PublicRsvpResponseSchema } from "@reintersect/effect/types";
import {
  AppStreamAvatarToolkitSlugSchema,
  AppStreamAvatarUrlSchema,
  AppStreamNameSchema,
  CALL_INVITEES_MAX,
  PosthogSessionIdSchema,
} from "@reintersect/zero/mutations";
import { Schema } from "effect";
import { AppStreamNotFoundError, AppStreamRevokedError } from "#appStreams/errors";
import {
  BetterAuthError,
  CustomEmojiNameInvalidError,
  CustomEmojiNameTakenError,
  DbError,
  HashError,
  IntegrationError,
  MemberHasNoAccessToAssetError,
  UnauthorizedError,
} from "#errors/index";
import {
  AuthMiddleware,
  MemberSchema,
  OrgMiddleware,
  OrgSchema,
  PaidMiddleware,
  SessionSchema,
  UserSchema,
} from "#middleware/definitions";
import {
  CallProcessingNotRetryableError,
  CallPromiseNotFoundError,
  CallRecapGuestNotFoundError,
  CallRecapNotReadyError,
  CallRelationshipsDeniedError,
} from "#routes/calls/errors";
import {
  ScreenStudioShareNotFound,
  ScreenStudioShareUnavailable,
} from "#routes/screenStudio/errors";
import {
  VideoUploadFailedError,
  VideoUploadNotReceivedError,
  VideoUploadRejectedError,
} from "#routes/videos/errors";
import {
  AgentTaskChunksQuerySchema,
  AgentTaskOutputPageSchema,
  AgentTaskPartsPageSchema,
} from "#schema/agentTasks";
import {
  CallContextSchema,
  MemberProfileNameSchema,
  SearchAnswerQuerySchema,
  SearchAnswerSchema,
  SearchSettledSchema,
  SubscriptionSchema,
  TokenHashSchema,
  TokenSchema,
} from "#schema/index";
import { ShareViewerCallSchema, ShareViewerSchema } from "#schema/shareViewer";
import {
  CompletedVideoUploadSchema,
  CreatedVideoUploadSchema,
  CreateVideoUploadPayload,
  FileUploadIdPath,
  VideoPlaybackSchema,
  VideoThumbnailQuerySchema,
  VideoTranscriptSchema,
} from "#schema/video";
import { DownloadQuerySchema } from "#utils/imageDownload";

const partsWithFilenamesAreFiles = { fieldMimeTypes: [] };

export const AssetApi = HttpApiGroup.make("Assets")
  .add(
    HttpApiEndpoint.get("resolveGif", "/asset/gif")
      .setUrlParams(Schema.Struct({ url: Schema.String.pipe(Schema.maxLength(2048)) }))
      .addSuccess(Schema.Struct({ src: Schema.NullOr(Schema.String) }))
      .middleware(OrgMiddleware),
  )
  .add(
    HttpApiEndpoint.get("getBanner", "/asset/banner/*")
      .addError(MemberHasNoAccessToAssetError)
      .addError(DbError)
      .addError(S3Error)
      .addError(NotFoundError)
      .middleware(OrgMiddleware),
  )
  .add(
    HttpApiEndpoint.get("getImage", "/asset/image/*")
      .addError(DbError)
      .addError(S3Error)
      .addError(MemberHasNoAccessToAssetError)
      .addError(NotAllowedError)
      .addError(GenericError)
      .addError(NotFoundError)
      .middleware(OrgMiddleware),
  )
  .add(
    HttpApiEndpoint.get("getFile", "/asset/file/*")
      .addError(DbError)
      .addError(S3Error)
      .addError(NotFoundError)
      .addError(NotAllowedError)
      .addError(GenericError)
      .addError(RateLimitError)
      .middleware(OrgMiddleware),
  );

export const LinkAssetsApi = HttpApiGroup.make("LinkAssets")
  .add(
    HttpApiEndpoint.get("getLinkImage", "/link/image/*")
      .addError(DbError)
      .addError(S3Error)
      .addError(NotFoundError)
      .middleware(OrgMiddleware),
  )
  .add(
    HttpApiEndpoint.get("getLinkFavicon", "/link/favicon/*")
      .addError(DbError)
      .addError(S3Error)
      .addError(NotFoundError)
      .middleware(OrgMiddleware),
  );

const ScreenStudioSharePath = Schema.Struct({ shareId: ScreenStudioShareIdSchema });

export const ScreenStudioEmbedApi = HttpApiGroup.make("ScreenStudioEmbed")
  .add(
    HttpApiEndpoint.get("getScreenStudioVideo", "/link/embed/screen-studio/:shareId/video").setPath(
      ScreenStudioSharePath,
    ),
  )
  .add(
    HttpApiEndpoint.get(
      "getScreenStudioPoster",
      "/link/embed/screen-studio/:shareId/poster",
    ).setPath(ScreenStudioSharePath),
  )
  .addError(ScreenStudioShareNotFound)
  .addError(ScreenStudioShareUnavailable)
  .middleware(OrgMiddleware);

export const WorkspaceApi = HttpApiGroup.make("Workspaces")
  .add(
    HttpApiEndpoint.post("createWorkspace", "/workspace")
      .setPayload(
        HttpApiSchema.Multipart(
          Schema.Struct({
            name: Schema.String,
            logo: Schema.OptionFromUndefinedOr(Multipart.FilesSchema),
          }),
          partsWithFilenamesAreFiles,
        ),
      )
      .addSuccess(
        Schema.Struct({
          id: Schema.String,
          name: Schema.String,
        }),
      )
      .addError(BetterAuthError)
      .addError(DbError)
      .addError(PosthogError)
      .addError(S3Error)
      .addError(GenericError)
      .addError(BadRequestError)
      .addError(HttpApiError.HttpApiDecodeError)
      .middleware(AuthMiddleware),
  )
  .add(
    HttpApiEndpoint.patch("updateWorkspace", "/workspace")
      .setPayload(
        HttpApiSchema.Multipart(
          Schema.Struct({
            logo: Multipart.FilesSchema,
          }),
          partsWithFilenamesAreFiles,
        ),
      )
      .addSuccess(
        Schema.Struct({
          key: Schema.String,
        }),
      )
      .addError(BetterAuthError)
      .addError(DbError)
      .addError(PosthogError)
      .addError(S3Error)
      .addError(GenericError)
      .addError(BadRequestError)
      .addError(HttpApiError.HttpApiDecodeError)
      .middleware(PaidMiddleware),
  )
  .add(
    HttpApiEndpoint.patch("updateWorkspaceImage", "/workspace/image")
      .setPayload(
        HttpApiSchema.Multipart(
          Schema.Struct({
            image: Multipart.FilesSchema,
          }),
          partsWithFilenamesAreFiles,
        ),
      )
      .addSuccess(
        Schema.Struct({
          key: Schema.String,
        }),
      )
      .addError(BetterAuthError)
      .addError(DbError)
      .addError(PosthogError)
      .addError(S3Error)
      .addError(GenericError)
      .addError(BadRequestError)
      .addError(HttpApiError.HttpApiDecodeError)
      .middleware(PaidMiddleware),
  );

export const MemberApi = HttpApiGroup.make("Members")
  .add(
    HttpApiEndpoint.get("featurebaseSSORedirect", "/member/featurebase/sso")
      .setUrlParams(
        Schema.Struct({
          return_to: Schema.OptionFromUndefinedOr(Schema.String),
          justReturnToken: Schema.OptionFromUndefinedOr(Schema.BooleanFromString),
        }),
      )
      .addSuccess(
        Schema.Union(
          Schema.Struct({
            token: Schema.String,
          }),
          Schema.Undefined.annotations({
            jsonSchema: {
              type: "undefined",
            },
          }),
        ),
      )
      .addError(BetterAuthError)
      .addError(HttpApiError.HttpApiDecodeError)
      .addError(GenericError)
      .addError(S3Error)
      .addError(NotFoundError)
      .addError(HashError)
      .addError(PosthogError)
      .addError(UnauthorizedError),
  )
  .add(
    HttpApiEndpoint.patch("updateMember", "/member/me")
      .setPayload(
        HttpApiSchema.Multipart(
          Schema.Struct({
            firstName: Schema.OptionFromUndefinedOr(MemberProfileNameSchema),
            lastName: Schema.OptionFromUndefinedOr(MemberProfileNameSchema),
            email: Schema.OptionFromUndefinedOr(Schema.String),
            image: Schema.OptionFromUndefinedOr(Multipart.FilesSchema),
            subtitle: Schema.OptionFromUndefinedOr(Schema.String),
          }),
          partsWithFilenamesAreFiles,
        ),
      )
      .addError(PosthogError)
      .addError(S3Error)
      .addError(GenericError)
      .addError(BadRequestError)
      .addError(DbError)
      .addError(MeilisearchError)
      .addError(AssertionError)
      .addError(HttpApiError.HttpApiDecodeError)
      .middleware(PaidMiddleware),
  )
  .add(
    HttpApiEndpoint.patch("updateMemberImage", "/member/me/image")
      .setPayload(
        HttpApiSchema.Multipart(
          Schema.Struct({
            image: Multipart.FilesSchema,
          }),
          partsWithFilenamesAreFiles,
        ),
      )
      .addError(PosthogError)
      .addError(S3Error)
      .addError(GenericError)
      .addError(BadRequestError)
      .addError(DbError)
      .addError(MeilisearchError)
      .addError(AssertionError)
      .addError(HttpApiError.HttpApiDecodeError)
      .middleware(PaidMiddleware),
  );

export const OnboardingApi = HttpApiGroup.make("Onboarding").add(
  HttpApiEndpoint.post("onboardingYou", "/onboarding/you")
    .setPayload(
      HttpApiSchema.Multipart(
        Schema.Struct({
          firstName: Schema.String,
          lastName: Schema.String,
          onboardingFlowId: Schema.optional(Schema.UUID),
          image: Schema.OptionFromUndefinedOr(Multipart.FilesSchema),
        }),
        partsWithFilenamesAreFiles,
      ),
    )
    .addSuccess(UserSchema)
    .addError(UnauthorizedError)
    .addError(PosthogError)
    .addError(S3Error)
    .addError(BetterAuthError)
    .addError(GenericError)
    .addError(BadRequestError)
    .addError(HttpApiError.HttpApiDecodeError),
);

export const OrganisationApi = HttpApiGroup.make("Organisations")
  .add(
    HttpApiEndpoint.patch("updateOrganisation", "/organisation").setPayload(
      HttpApiSchema.Multipart(
        Schema.Struct({
          name: Schema.OptionFromUndefinedOr(Schema.String),
          logo: Schema.OptionFromUndefinedOr(Multipart.FilesSchema),
        }),
        partsWithFilenamesAreFiles,
      ),
    ),
  )
  .addError(BetterAuthError)
  .addError(DbError)
  .addError(PosthogError)
  .addError(S3Error)
  .addError(GenericError)
  .addError(BadRequestError)
  .addError(HttpApiError.HttpApiDecodeError)
  .middleware(PaidMiddleware);

export const TeamApi = HttpApiGroup.make("Teams")
  .add(
    HttpApiEndpoint.patch("updateTeam", "/team/:slug")
      .setPath(
        Schema.Struct({
          slug: Schema.String,
        }),
      )
      .setPayload(
        HttpApiSchema.Multipart(
          Schema.Struct({
            banner: Schema.OptionFromUndefinedOr(Multipart.FilesSchema),
          }),
          partsWithFilenamesAreFiles,
        ),
      )
      .addError(DbError)
      .addError(NotFoundError)
      .addError(GenericError)
      .addError(BadRequestError)
      .addError(S3Error)
      .addError(MeilisearchError)
      .addError(PosthogError)
      .addError(HttpApiError.HttpApiDecodeError),
  )
  .middleware(PaidMiddleware);

export const CustomEmojiApi = HttpApiGroup.make("CustomEmoji")
  .add(
    HttpApiEndpoint.post("create", "/custom-emoji")
      .setPayload(
        HttpApiSchema.Multipart(
          Schema.Struct({
            name: Schema.String,
            teamId: Schema.OptionFromUndefinedOr(Schema.String),
            meaning: Schema.OptionFromUndefinedOr(Schema.String),
            file: Multipart.SingleFileSchema,
          }),
          partsWithFilenamesAreFiles,
        ),
      )
      .addSuccess(Schema.Struct({ id: Schema.String }))
      .addError(CustomEmojiNameInvalidError)
      .addError(CustomEmojiNameTakenError)
      .addError(BadRequestError)
      .addError(NotFoundError)
      .addError(RateLimitError)
      .addError(DbError)
      .addError(S3Error)
      .addError(GenericError)
      .addError(HttpApiError.HttpApiDecodeError),
  )
  .middleware(PaidMiddleware);

const AppStreamCirclePath = Schema.Struct({ slug: Schema.String });

const AppStreamPath = Schema.Struct({ slug: Schema.String, id: Schema.String });

const AppStreamUrl = Schema.Struct({ url: Schema.String });

const AppStreamImageFile = Multipart.SingleFileSchema.pipe(
  Schema.filter((file) => file.contentType.startsWith("image/"), {
    message: () => "The avatar must be an image",
  }),
);

const CreateAppStreamPayload = Schema.Struct({
  name: AppStreamNameSchema,
  delivery: Schema.Literal("digest", "instant"),
  avatarUrl: Schema.optional(AppStreamAvatarUrlSchema),
  avatarToolkitSlug: Schema.optional(AppStreamAvatarToolkitSlugSchema),
});

export const AppStreamApi = HttpApiGroup.make("AppStreams")
  .add(
    HttpApiEndpoint.post("createAppStream", "/team/:slug/app-streams")
      .setPath(AppStreamCirclePath)
      .setPayload(CreateAppStreamPayload)
      .addSuccess(Schema.Struct({ id: Schema.String, url: Schema.String })),
  )
  .add(
    HttpApiEndpoint.get("getAppStreamUrl", "/team/:slug/app-streams/:id/url")
      .setPath(AppStreamPath)
      .addSuccess(AppStreamUrl),
  )
  .add(
    HttpApiEndpoint.post("rotateAppStreamSecret", "/team/:slug/app-streams/:id/rotate")
      .setPath(AppStreamPath)
      .addSuccess(AppStreamUrl),
  )
  .add(
    HttpApiEndpoint.put("uploadAppStreamAvatar", "/team/:slug/app-streams/:id/avatar")
      .setPath(AppStreamPath)
      .setPayload(
        HttpApiSchema.Multipart(
          Schema.Struct({ avatar: AppStreamImageFile }),
          partsWithFilenamesAreFiles,
        ),
      )
      .addSuccess(Schema.Struct({ avatarKey: Schema.String }))
      .addError(S3Error)
      .addError(GenericError),
  )
  .addError(NotFoundError)
  .addError(AppStreamNotFoundError, { status: 404 })
  .addError(AppStreamRevokedError, { status: 409 })
  .addError(DbError)
  .addError(HttpApiError.HttpApiDecodeError)
  .middleware(PaidMiddleware);

export const FileApi = HttpApiGroup.make("Files")
  .add(
    HttpApiEndpoint.post("upload", "/files/upload")
      .setPayload(
        HttpApiSchema.Multipart(
          Schema.Struct({
            file: Multipart.SingleFileSchema,
          }),
          partsWithFilenamesAreFiles,
        ),
      )
      .addSuccess(
        Schema.Struct({
          id: Schema.String,
        }),
      )
      .addError(BetterAuthError)
      .addError(DbError)
      .addError(S3Error)
      .addError(GenericError)
      .addError(UnauthorizedError)
      .addError(RateLimitError)
      .middleware(PaidMiddleware),
  )
  .add(
    HttpApiEndpoint.get("download", "/files/download/:id")
      .setPath(Schema.Struct({ id: Schema.String }))
      .setUrlParams(DownloadQuerySchema)
      .addSuccess(
        Schema.Struct({
          url: Schema.String,
          fileName: Schema.String,
          mimeType: Schema.String,
        }),
      )
      .addError(BetterAuthError)
      .addError(DbError)
      .addError(S3Error)
      .addError(GenericError)
      .addError(NotFoundError)
      .addError(NotAllowedError)
      .addError(RateLimitError)
      .middleware(OrgMiddleware)
      .middleware(PaidMiddleware),
  )
  .add(
    HttpApiEndpoint.post("createDownloadLink", "/files/link/:id")
      .setPath(Schema.Struct({ id: Schema.String }))
      .addSuccess(
        Schema.Struct({
          shareId: Schema.String,
          fileName: Schema.String,
          mimeType: Schema.String,
        }),
      )
      .addError(BetterAuthError)
      .addError(DbError)
      .addError(GenericError)
      .addError(NotFoundError)
      .addError(NotAllowedError)
      .addError(RateLimitError)
      .addError(RedisError)
      .middleware(OrgMiddleware)
      .middleware(PaidMiddleware),
  )
  .add(
    HttpApiEndpoint.post("resolveDownloadLink", "/files/link/:shareId/resolve")
      .setPath(Schema.Struct({ shareId: Schema.String }))
      .addSuccess(
        Schema.Struct({
          url: Schema.String,
          fileName: Schema.String,
          mimeType: Schema.String,
        }),
      )
      .addError(BetterAuthError)
      .addError(DbError)
      .addError(GenericError)
      .addError(NotFoundError)
      .addError(RateLimitError)
      .addError(RedisError)
      .addError(S3Error)
      .addError(UnauthorizedError)
      .middleware(AuthMiddleware),
  );

export const ZeroApi = HttpApiGroup.make("Zero")
  .add(
    HttpApiEndpoint.post("push", "/zero/push")
      .setPayload(Schema.Any.pipe(HttpApiSchema.withEncoding({ kind: "Json" })))
      .setUrlParams(
        Schema.Struct({
          schema: Schema.String,
          appID: Schema.String,
        }),
      )
      .addError(Schema.Any.pipe(HttpApiSchema.withEncoding({ kind: "Json" })))
      .addSuccess(Schema.Any.pipe(HttpApiSchema.withEncoding({ kind: "Json" })))
      .middleware(PaidMiddleware),
  )
  .add(
    HttpApiEndpoint.post("queries", "/zero/queries")
      .setPayload(Schema.Any.pipe(HttpApiSchema.withEncoding({ kind: "Json" })))
      .addError(Schema.Any.pipe(HttpApiSchema.withEncoding({ kind: "Json" })))
      .addSuccess(Schema.Any.pipe(HttpApiSchema.withEncoding({ kind: "Json" })))
      .middleware(OrgMiddleware),
  );

const DomainJoinOfferSchema = Schema.NullOr(
  Schema.Struct({
    organizationId: Schema.String,
    name: Schema.String,
    logo: Schema.NullOr(Schema.String),
    imageTransformedAt: Schema.NullOr(Schema.Number),
    memberCount: Schema.Number,
  }),
);

export const PartialAuthData = Schema.TaggedStruct("Partial", {
  hasOrganizations: Schema.Boolean,
  domainJoinOffer: DomainJoinOfferSchema,
  dismissedDomainJoinOffer: DomainJoinOfferSchema,
  usesPublicEmailDomain: Schema.Boolean,
  session: SessionSchema,
  user: UserSchema,
});

export const FullAuthData = Schema.TaggedStruct("Full", {
  session: SessionSchema,
  user: UserSchema,
  org: OrgSchema,
  member: MemberSchema,
  domainJoinOffer: DomainJoinOfferSchema,
  dismissedDomainJoinOffer: DomainJoinOfferSchema,
  usesPublicEmailDomain: Schema.Boolean,
  featurebase: TokenHashSchema,
  intercom: TokenHashSchema,
  meilisearch: TokenSchema,
  subscriptions: Schema.Array(SubscriptionSchema),
  activeSubscription: Schema.optional(SubscriptionSchema),
});

export const AuthData = Schema.Union(PartialAuthData, FullAuthData);

export const UserApi = HttpApiGroup.make("User").add(
  HttpApiEndpoint.get("getAuthData", "/user/auth-data")
    .addSuccess(AuthData)
    .addError(BetterAuthError)
    .addError(GenericError)
    .addError(DbError)
    .addError(RedisError)
    .addError(UnauthorizedError)
    .addError(HashError)
    .addError(S3Error)
    .addError(MeilisearchError),
);

export const InviteApi = HttpApiGroup.make("Invite").add(
  HttpApiEndpoint.get("getInviteInfo", "/invite/:id")
    .setPath(
      Schema.Struct({
        id: Schema.String,
      }),
    )
    .addSuccess(
      Schema.Struct({
        orgName: Schema.String,
        orgId: Schema.String,
        orgLogo: Schema.NullOr(Schema.String),
        orgImageTransformedAt: Schema.NullOr(Schema.Number),
        inviterName: Schema.String,
        inviterImage: Schema.NullOr(Schema.String),
        expiresAt: Schema.Number,
      }),
    )
    .addError(DbError)
    .addError(NotFoundError)
    .addError(S3Error),
);

const ChatStreamUrlParams = Schema.Struct({
  wait: Schema.optional(Schema.String),
  message: Schema.optional(Schema.String),
  step: Schema.optional(Schema.NumberFromString.pipe(Schema.int(), Schema.nonNegative())),
}).pipe(
  Schema.filter(({ message, step }) => (message === undefined) === (step === undefined), {
    message: () => "message and step must be sent together",
  }),
);

export const ChatApi = HttpApiGroup.make("Chat")
  .add(
    HttpApiEndpoint.post("chatPost", "/chat")
      .setPayload(
        Schema.Struct({
          message: ValidUIMessage<AgentUIMessage>(),
          id: Schema.String,
          modelProvider: ModelProviderSchema,
          modelId: Schema.String,
          reasoningEffort: Schema.optional(ReasoningEffort),
          streamId: Schema.optional(Cuid2Schema),
          eventId: Schema.optional(UlidSchema),
          assistantMessageId: Schema.optional(Cuid2Schema),
          clientToolResult: Schema.optional(ClientToolResultSchema),
          posthogSessionId: Schema.optional(PosthogSessionIdSchema),
        }),
      )
      .addSuccess(
        Schema.String.pipe(
          HttpApiSchema.withEncoding({ kind: "Text", contentType: "text/event-stream" }),
        ),
      )
      .addError(HttpApiError.HttpApiDecodeError)
      .addError(GenericError)
      .addError(UnauthorizedError)
      .addError(RateLimitError)
      .addError(ModelCredentialsMissingError)
      .addError(ModelNotAvailableError)
      .addError(NotFoundError)
      .addError(ReasoningEffortUnsupportedError)
      .addError(InvalidTiptapContentError)
      .middleware(PaidMiddleware),
  )
  .add(
    HttpApiEndpoint.get("chatStream", "/chat/stream/:id")
      .setPath(Schema.Struct({ id: Schema.String }))
      .setUrlParams(ChatStreamUrlParams)
      .addSuccess(
        Schema.String.pipe(
          HttpApiSchema.withEncoding({ kind: "Text", contentType: "text/event-stream" }),
        ),
      )
      .addSuccess(Schema.Void, { status: 204 })
      .addError(HttpApiError.HttpApiDecodeError)
      .addError(GenericError)
      .addError(UnauthorizedError)
      .addError(RateLimitError)
      .addError(NotFoundError)
      .middleware(PaidMiddleware),
  )
  .add(
    HttpApiEndpoint.post("stopGeneration", "/chat/stream/:id/stop")
      .setPath(Schema.Struct({ id: Schema.String }))
      .addSuccess(Schema.Void)
      .addError(HttpApiError.HttpApiDecodeError)
      .addError(GenericError)
      .addError(UnauthorizedError)
      .addError(RateLimitError)
      .addError(NotFoundError)
      .middleware(PaidMiddleware),
  )
  .add(
    HttpApiEndpoint.get("codingCommandStream", "/chat/:id/commands/:commandId/stream")
      .setPath(Schema.Struct({ id: Schema.String, commandId: Schema.String }))
      .addSuccess(
        Schema.String.pipe(
          HttpApiSchema.withEncoding({ kind: "Text", contentType: "text/event-stream" }),
        ),
      )
      .addError(GenericError)
      .addError(UnauthorizedError)
      .addError(NotFoundError)
      .middleware(PaidMiddleware),
  )
  .add(
    HttpApiEndpoint.get("codingCommandOutput", "/chat/:id/commands/:commandId/output")
      .setPath(Schema.Struct({ id: Schema.String, commandId: Schema.String }))
      .setUrlParams(
        Schema.Struct({ afterCursor: Schema.optional(Schema.NumberFromString.pipe(Schema.int())) }),
      )
      .addSuccess(
        Schema.Struct({
          chunks: Schema.Array(
            Schema.Struct({
              cursor: Schema.NonNegativeInt,
              stream: Schema.Literal("Stdout", "Stderr"),
              content: Schema.String,
            }),
          ),
          cursor: Schema.NonNegativeInt,
          hasMore: Schema.Boolean,
          totalBytes: Schema.NonNegativeInt,
          totalLines: Schema.NonNegativeInt,
        }),
      )
      .addError(GenericError)
      .addError(UnauthorizedError)
      .addError(NotFoundError)
      .middleware(PaidMiddleware),
  )
  .add(
    HttpApiEndpoint.post("codingCommandInput", "/chat/:id/commands/:commandId/input")
      .setPath(Schema.Struct({ id: Schema.String, commandId: Schema.String }))
      .setPayload(Schema.Struct({ input: Schema.String.pipe(Schema.maxLength(100_000)) }))
      .addSuccess(Schema.Void)
      .addError(GenericError)
      .addError(UnauthorizedError)
      .addError(NotFoundError)
      .middleware(PaidMiddleware),
  )
  .add(
    HttpApiEndpoint.post("codingCommandStop", "/chat/:id/commands/:commandId/stop")
      .setPath(Schema.Struct({ id: Schema.String, commandId: Schema.String }))
      .addSuccess(Schema.Void)
      .addError(GenericError)
      .addError(UnauthorizedError)
      .addError(NotFoundError)
      .middleware(PaidMiddleware),
  )
  .add(
    HttpApiEndpoint.post("codingSandboxWake", "/chat/:id/sandbox/wake")
      .setPath(Schema.Struct({ id: Schema.String }))
      .addSuccess(SandboxWakeResponse)
      .addError(GenericError)
      .addError(UnauthorizedError)
      .addError(NotFoundError)
      .middleware(PaidMiddleware),
  )
  .add(
    HttpApiEndpoint.post("agentSessionReset", "/chat/:id/agent-session/reset")
      .setPath(Schema.Struct({ id: Schema.String }))
      .addSuccess(Schema.Void)
      .addError(GenericError)
      .addError(UnauthorizedError)
      .addError(NotFoundError)
      .addError(NotAllowedError)
      .middleware(PaidMiddleware),
  );

export const ChatTasksApi = HttpApiGroup.make("ChatTasks")
  .add(
    HttpApiEndpoint.get("taskParts", "/chat/:id/tasks/:taskId/parts")
      .setPath(Schema.Struct({ id: Schema.String, taskId: Schema.String }))
      .setUrlParams(AgentTaskChunksQuerySchema)
      .addSuccess(AgentTaskPartsPageSchema)
      .addError(GenericError)
      .addError(UnauthorizedError)
      .addError(NotFoundError)
      .middleware(PaidMiddleware),
  )
  .add(
    HttpApiEndpoint.get("taskOutput", "/chat/:id/tasks/:taskId/output")
      .setPath(Schema.Struct({ id: Schema.String, taskId: Schema.String }))
      .setUrlParams(AgentTaskChunksQuerySchema)
      .addSuccess(AgentTaskOutputPageSchema)
      .addError(GenericError)
      .addError(UnauthorizedError)
      .addError(NotFoundError)
      .middleware(PaidMiddleware),
  );

export const SearchApi = HttpApiGroup.make("Search")
  .add(
    HttpApiEndpoint.post("searchAnswer", "/search/answer")
      .setPayload(Schema.Struct({ query: SearchAnswerQuerySchema }))
      .addSuccess(SearchAnswerSchema)
      .addSuccess(Schema.Void, { status: 204 })
      .addError(HttpApiError.HttpApiDecodeError)
      .middleware(PaidMiddleware),
  )
  .add(
    HttpApiEndpoint.post("searchSettled", "/search/settled")
      .setPayload(Schema.Struct({ query: SearchAnswerQuerySchema }))
      .addSuccess(SearchSettledSchema)
      .addSuccess(Schema.Void, { status: 204 })
      .addError(HttpApiError.HttpApiDecodeError)
      .middleware(PaidMiddleware),
  );

export const IntegrationApi = HttpApiGroup.make("Integrations").add(
  HttpApiEndpoint.get("integrationOAuthCallback", "/integrations/:provider/callback")
    .setPath(Schema.Struct({ provider: Schema.String }))
    .setUrlParams(
      Schema.Struct({
        code: Schema.OptionFromUndefinedOr(Schema.String),
        state: Schema.OptionFromUndefinedOr(Schema.String),
        error: Schema.OptionFromUndefinedOr(Schema.String),
        error_description: Schema.OptionFromUndefinedOr(Schema.String),
        installation_id: Schema.OptionFromUndefinedOr(Schema.String),
        setup_action: Schema.OptionFromUndefinedOr(Schema.String),
      }),
    )
    .addSuccess(
      Schema.Undefined.annotations({
        jsonSchema: {
          type: "undefined",
        },
      }),
    )
    .addError(BetterAuthError)
    .addError(HttpApiError.HttpApiDecodeError)
    .addError(IntegrationError)
    .addError(GenericError)
    .middleware(OrgMiddleware),
);

export const SlackImportApi = HttpApiGroup.make("SlackImport").add(
  HttpApiEndpoint.get("slackOAuthCallback", "/slack-import/oauth/callback")
    .setUrlParams(
      Schema.Struct({
        code: Schema.OptionFromUndefinedOr(Schema.String),
        state: Schema.OptionFromUndefinedOr(Schema.String),
        error: Schema.OptionFromUndefinedOr(Schema.String),
      }),
    )
    .addSuccess(
      Schema.Undefined.annotations({
        jsonSchema: {
          type: "undefined",
        },
      }),
    )
    .addError(HttpApiError.HttpApiDecodeError),
);

const WebhookAccepted = Schema.Struct({ status: Schema.Literal("ok") });

export const IntegrationWebhookApi = HttpApiGroup.make("IntegrationWebhooks")
  .add(
    HttpApiEndpoint.post("composioWebhook", "/integrations/composio/webhook")
      .addSuccess(WebhookAccepted)
      .addError(WebhookSignatureError)
      .addError(WebhookPayloadError),
  )
  .add(
    HttpApiEndpoint.post("githubWebhook", "/integrations/github/webhook")
      .addSuccess(WebhookAccepted)
      .addError(WebhookSignatureError)
      .addError(WebhookPayloadError),
  )
  .add(
    HttpApiEndpoint.post("linearWebhook", "/integrations/linear/webhook")
      .addSuccess(WebhookAccepted)
      .addError(WebhookSignatureError)
      .addError(WebhookPayloadError),
  )
  .add(
    HttpApiEndpoint.post("granolaWebhook", "/integrations/granola/webhook/:integrationId")
      .setPath(Schema.Struct({ integrationId: Schema.String }))
      .addSuccess(WebhookAccepted)
      .addError(WebhookSignatureError)
      .addError(WebhookPayloadError),
  );

const CallPath = Schema.Struct({ callId: Schema.String });

const CallStatus = Schema.Literal("scheduled", "live", "ended", "cancelled");

const CallParticipantKind = Schema.Literal("member", "guest", "agent");

const CallChatMessage = Schema.Struct({
  id: Schema.String,
  participantId: Schema.String,
  kind: CallParticipantKind,
  memberId: Schema.NullOr(Schema.String),
  name: Schema.String,
  image: Schema.NullOr(Schema.String),
  imageTransformedAt: Schema.NullOr(Schema.Number),
  body: Schema.String,
  createdAt: Schema.String,
  reactions: Schema.Array(CallChatReactionSummary),
  customEmoji: Schema.Array(CallChatCustomEmoji),
});

const CallChatMessagePath = Schema.Struct({ messageId: Schema.String });

const CallItemPath = Schema.Struct({ itemId: Schema.String });

const CallChatReactionBody = Schema.Struct({ emoji: CallChatReactionEmoji });

const CallChatReactions = Schema.Array(CallChatReactionSummary);

const CallChatBody = Schema.Struct({ body: Schema.String });

const CallChatPage = Schema.Struct({ messages: Schema.Array(CallChatMessage) });

const CallChatCursor = Schema.Struct({ after: Schema.optional(Schema.String) });

const CallJoinGrant = Schema.Struct({
  url: Schema.String,
  token: Schema.String,
  identity: Schema.String,
  roomName: Schema.String,
});

export const CallApi = HttpApiGroup.make("Calls")
  .add(
    HttpApiEndpoint.post("joinCall", "/calls/:callId/join")
      .setPath(CallPath)
      .addSuccess(Schema.extend(CallJoinGrant, Schema.Struct({ participantId: Schema.String })))
      .addError(CallNotJoinableError)
      .addError(AnotherCallLiveError)
      .addError(CallsConfigurationError),
  )
  .add(
    HttpApiEndpoint.post("connectedToCall", "/calls/:callId/connected")
      .setPath(CallPath)
      .setPayload(Schema.Struct({ participantSid: Schema.String.pipe(Schema.pattern(/^PA_\w+$/)) }))
      .addSuccess(Schema.Struct({})),
  )
  .add(
    HttpApiEndpoint.post("endCall", "/calls/:callId/end")
      .setPath(CallPath)
      .addSuccess(Schema.Struct({ status: Schema.Literal("ended") })),
  )
  .add(
    HttpApiEndpoint.post("postCallChat", "/calls/:callId/chat")
      .setPath(CallPath)
      .setPayload(CallChatBody)
      .addSuccess(CallChatMessage)
      .addError(CallChatMessageInvalidError)
      .addError(CallChatClosedError),
  )
  .add(
    HttpApiEndpoint.post("toggleCallChatReaction", "/calls/:callId/chat/:messageId/reactions")
      .setPath(Schema.extend(CallPath, CallChatMessagePath))
      .setPayload(CallChatReactionBody)
      .addSuccess(CallChatReactions)
      .addError(CallChatMessageNotFoundError)
      .addError(CallChatReactionInvalidError)
      .addError(CallChatClosedError),
  )
  .add(
    HttpApiEndpoint.get("listCallChat", "/calls/:callId/chat")
      .setPath(CallPath)
      .setUrlParams(CallChatCursor)
      .addSuccess(CallChatPage),
  )
  .add(
    HttpApiEndpoint.get("getCallContext", "/calls/:callId/context")
      .setPath(CallPath)
      .addSuccess(CallContextSchema)
      .addError(RateLimitError),
  )
  .add(
    HttpApiEndpoint.get("getCallLive", "/calls/:callId/live")
      .setPath(CallPath)
      .addSuccess(CallLiveSchema)
      .addError(RateLimitError),
  )
  .add(
    HttpApiEndpoint.post("nudgeCallMember", "/calls/:callId/nudge")
      .setPath(CallPath)
      .setPayload(Schema.Struct({ memberId: Schema.String }))
      .addSuccess(Schema.Struct({ status: Schema.Literal("sent") }))
      .addError(CallNudgeAlreadySentError)
      .addError(CallNudgeTargetInvalidError)
      .addError(RateLimitError),
  )
  .add(
    HttpApiEndpoint.post("rotateCallShareToken", "/calls/:callId/share-token/rotate")
      .setPath(CallPath)
      .addSuccess(Schema.Struct({ shareToken: Schema.String })),
  )
  .add(
    HttpApiEndpoint.post("retryCallProcessing", "/calls/:callId/processing/retry")
      .setPath(CallPath)
      .addSuccess(Schema.Struct({}))
      .addError(CallProcessingNotRetryableError),
  )
  .add(
    HttpApiEndpoint.post("getCircleCallRelationships", "/calls/relationships")
      .setPayload(CircleRelationshipsQuerySchema)
      .addSuccess(CircleRelationshipsSchema)
      .addError(CallRelationshipsDeniedError)
      .addError(RateLimitError),
  )
  .add(
    HttpApiEndpoint.get("getCallRelationships", "/calls/:callId/relationships")
      .setPath(CallPath)
      .addSuccess(CallRelationshipsSchema)
      .addError(RateLimitError),
  )
  .add(
    HttpApiEndpoint.post("markCallPromiseKept", "/calls/:callId/promises/:memoryId/kept")
      .setPath(Schema.extend(CallPath, Schema.Struct({ memoryId: Schema.String })))
      .addSuccess(Schema.Struct({ keptAt: Schema.Number }))
      .addError(CallPromiseNotFoundError),
  )
  .add(
    HttpApiEndpoint.post("dismissCallItem", "/calls/:callId/items/:itemId/dismiss")
      .setPath(Schema.extend(CallPath, CallItemPath))
      .addSuccess(Schema.Void, { status: 204 })
      .addError(CallLiveItemNotFoundError)
      .addError(CallLiveItemRefusedError)
      .addError(RateLimitError),
  )
  .add(
    HttpApiEndpoint.post("reassignCallItem", "/calls/:callId/items/:itemId/reassign")
      .setPath(Schema.extend(CallPath, CallItemPath))
      .setPayload(Schema.Struct({ identity: Schema.String }))
      .addSuccess(Schema.Void, { status: 204 })
      .addError(CallLiveItemNotFoundError)
      .addError(CallLiveItemRefusedError)
      .addError(RateLimitError),
  )
  .add(
    HttpApiEndpoint.post("sendCallRecapToGuests", "/calls/:callId/recap/send")
      .setPath(CallPath)
      .setPayload(
        Schema.Struct({
          inviteIds: Schema.NonEmptyArray(Schema.String).pipe(Schema.maxItems(CALL_INVITEES_MAX)),
        }),
      )
      .addSuccess(
        Schema.Struct({
          invites: Schema.Array(
            Schema.Struct({
              id: Schema.String,
              recapSentAt: Schema.Number,
              recapSentById: Schema.String,
            }),
          ),
        }),
      )
      .addError(CallRecapNotReadyError)
      .addError(CallRecapGuestNotFoundError)
      .addError(RateLimitError),
  )
  .add(
    HttpApiEndpoint.post("setCallOffRecord", "/calls/:callId/off-record")
      .setPath(CallPath)
      .setPayload(Schema.Struct({ offRecord: Schema.Boolean }))
      .addSuccess(Schema.Struct({ offRecordSince: Schema.NullOr(Schema.Number) }))
      .addError(CallOffRecordRefusedError),
  )
  .add(
    HttpApiEndpoint.del("deleteCallRecap", "/calls/:callId/recap")
      .setPath(CallPath)
      .addSuccess(Schema.Struct({ recapDeletedAt: Schema.Number }))
      .addError(CallRecapNotDeletableError),
  )
  .addError(CallNotFoundError)
  .addError(CallAccessDeniedError)
  .addError(DbError)
  .addError(HttpApiError.ServiceUnavailable)
  .middleware(PaidMiddleware);

export const VideoUploadsApi = HttpApiGroup.make("VideoUploads")
  .add(
    HttpApiEndpoint.post("createVideoUpload", "/video/uploads")
      .setPayload(CreateVideoUploadPayload)
      .addSuccess(CreatedVideoUploadSchema)
      .addError(VideoUploadRejectedError)
      .addError(RateLimitError),
  )
  .add(
    HttpApiEndpoint.post("completeVideoUpload", "/video/uploads/:fileUploadId/complete")
      .setPath(FileUploadIdPath)
      .addSuccess(CompletedVideoUploadSchema)
      .addError(NotFoundError)
      .addError(VideoUploadNotReceivedError)
      .addError(VideoUploadFailedError),
  )
  .addError(DbError)
  .addError(HttpApiError.ServiceUnavailable)
  .middleware(PaidMiddleware);

const CallGuestEmail = Schema.compose(Schema.Trim, Schema.Lowercase).pipe(
  Schema.pattern(/^[^\s@]+@[^\s@]+\.[^\s@]+$/u),
  Schema.maxLength(254),
);

const CallPresentPeople = Schema.Array(
  Schema.Struct({
    identity: Schema.String,
    name: Schema.String,
    kind: CallParticipantKind,
    image: Schema.NullOr(Schema.String),
    imageTransformedAt: Schema.NullOr(Schema.Number),
  }),
);

export const CallGuestApi = HttpApiGroup.make("CallGuest")
  .add(
    HttpApiEndpoint.get("getCallLinkInfo", "/call-guest/link/:shareToken")
      .setPath(Schema.Struct({ shareToken: Schema.String }))
      .addSuccess(
        Schema.Struct({
          status: CallStatus,
          scheduledFor: Schema.NullOr(Schema.Number),
          title: Schema.NullOr(Schema.String),
          workspaceName: Schema.String,
          present: CallPresentPeople,
          memberPath: Schema.NullOr(Schema.String),
        }),
      )
      .addError(CallLinkInvalidError),
  )
  .add(
    HttpApiEndpoint.post("enterCall", "/call-guest/enter")
      .setPayload(
        Schema.Struct({
          shareToken: Schema.optional(Schema.String),
          inviteToken: Schema.optional(Schema.String),
          name: Schema.String,
          email: CallGuestEmail,
        }),
      )
      .addSuccess(
        Schema.Struct({
          participantId: Schema.String,
          credential: Schema.String,
          callId: Schema.String,
        }),
      )
      .addError(CallGuestNameInvalidError)
      .addError(CallLinkInvalidError)
      .addError(CallNotJoinableError)
      .addError(CallNotFoundError),
  )
  .add(
    HttpApiEndpoint.get("getCallGuestState", "/call-guest/state")
      .addSuccess(
        Schema.Struct({
          status: Schema.Literal("scheduled", "lobby", "joinable", "ended"),
          scheduledFor: Schema.NullOr(Schema.Number),
          presentCount: Schema.Number,
          present: CallPresentPeople,
        }),
      )
      .addError(CallGuestUnauthorizedError),
  )
  .add(
    HttpApiEndpoint.post("joinCallAsGuest", "/call-guest/join")
      .addSuccess(CallJoinGrant)
      .addError(CallGuestUnauthorizedError)
      .addError(CallNotJoinableError)
      .addError(CallsConfigurationError),
  )
  .add(
    HttpApiEndpoint.post("postCallGuestChat", "/call-guest/chat")
      .setPayload(CallChatBody)
      .addSuccess(CallChatMessage)
      .addError(CallGuestUnauthorizedError)
      .addError(CallChatMessageInvalidError)
      .addError(CallChatClosedError)
      .addError(CallAccessDeniedError),
  )
  .add(
    HttpApiEndpoint.post("toggleCallGuestChatReaction", "/call-guest/chat/:messageId/reactions")
      .setPath(CallChatMessagePath)
      .setPayload(CallChatReactionBody)
      .addSuccess(CallChatReactions)
      .addError(CallGuestUnauthorizedError)
      .addError(CallChatMessageNotFoundError)
      .addError(CallChatReactionInvalidError)
      .addError(CallChatClosedError)
      .addError(CallAccessDeniedError),
  )
  .add(
    HttpApiEndpoint.get("listCallGuestChat", "/call-guest/chat")
      .setUrlParams(CallChatCursor)
      .addSuccess(CallChatPage)
      .addError(CallGuestUnauthorizedError),
  )
  .addError(RateLimitError)
  .addError(DbError)
  .addError(HttpApiError.ServiceUnavailable);

export const CallRsvpApi = HttpApiGroup.make("CallRsvp")
  .add(
    HttpApiEndpoint.get("getCallRsvp", "/call-rsvp/:token")
      .setPath(Schema.Struct({ token: Schema.String }))
      .addSuccess(PublicRsvpResponseSchema)
      .addError(CallLinkInvalidError)
      .addError(RateLimitError),
  )
  .add(
    HttpApiEndpoint.get("getCallRsvpCalendar", "/call-rsvp/:token/invite.ics")
      .setPath(Schema.Struct({ token: Schema.String }))
      .addSuccess(
        Schema.String.pipe(
          HttpApiSchema.withEncoding({ kind: "Text", contentType: "text/calendar" }),
        ),
      )
      .addError(CallLinkInvalidError)
      .addError(CallRsvpCalendarUnavailableError)
      .addError(RateLimitError),
  )
  .add(
    HttpApiEndpoint.post("recordCallRsvp", "/call-rsvp")
      .setPayload(Schema.Struct({ inviteToken: Schema.String, response: CallRsvpResponse }))
      .addSuccess(
        Schema.Struct({
          title: Schema.NullOr(Schema.String),
          scheduledFor: Schema.NullOr(Schema.Number),
          response: CallRsvpResponse,
          shareToken: Schema.String,
        }),
      )
      .addError(CallLinkInvalidError)
      .addError(CallRsvpClosedError)
      .addError(RateLimitError),
  )
  .add(
    HttpApiEndpoint.post("recordCalendarRsvp", "/call-rsvp/calendar")
      .addSuccess(WebhookAccepted)
      .addError(CallRsvpSignatureError)
      .addError(CallRsvpPayloadError)
      .addError(CallRsvpAttendeeNotFoundError)
      .addError(CallRsvpClosedError),
  )
  .addError(DbError)
  .addError(HttpApiError.ServiceUnavailable);

const CallRecapTokenPath = Schema.Struct({ token: Schema.String });

export const CallRecapApi = HttpApiGroup.make("CallRecap")
  .add(
    HttpApiEndpoint.get("getCallRecap", "/call-recap/:token")
      .setPath(CallRecapTokenPath)
      .addSuccess(PublicRecapResponseSchema)
      .addError(CallRecapUnavailableError),
  )
  .add(
    HttpApiEndpoint.get("getCallRecapEvents", "/call-recap/:token/events")
      .setPath(CallRecapTokenPath)
      .addSuccess(
        Schema.String.pipe(
          HttpApiSchema.withEncoding({ kind: "Text", contentType: "text/event-stream" }),
        ),
      )
      .addError(CallRecapUnavailableError),
  )
  .add(
    HttpApiEndpoint.post("recordCallRecapOpen", "/call-recap/:token/open")
      .setPath(CallRecapTokenPath)
      .addSuccess(Schema.Void, { status: 204 })
      .addError(CallRecapUnavailableError),
  )
  .addError(RateLimitError)
  .addError(DbError)
  .addError(HttpApiError.ServiceUnavailable);

export const ShareViewerApi = HttpApiGroup.make("ShareViewer")
  .add(HttpApiEndpoint.get("getShareViewer", "/share-viewer").addSuccess(ShareViewerSchema))
  .add(
    HttpApiEndpoint.get("getShareViewerRecap", "/share-viewer/call-recap/:token")
      .setPath(CallRecapTokenPath)
      .addSuccess(ShareViewerCallSchema)
      .addError(RateLimitError),
  )
  .add(
    HttpApiEndpoint.get("getShareViewerRsvp", "/share-viewer/call-rsvp/:token")
      .setPath(CallRecapTokenPath)
      .addSuccess(ShareViewerCallSchema)
      .addError(RateLimitError),
  )
  .addError(DbError)
  .addError(HttpApiError.ServiceUnavailable)
  .middleware(AuthMiddleware);

export const LiveKitWebhookApi = HttpApiGroup.make("LiveKitWebhook").add(
  HttpApiEndpoint.post("livekitWebhook", "/livekit/webhook")
    .addSuccess(WebhookAccepted)
    .addError(WebhookSignatureError)
    .addError(WebhookPayloadError)
    .addError(HttpApiError.ServiceUnavailable),
);

export const VideosApi = HttpApiGroup.make("Videos")
  .add(
    HttpApiEndpoint.get("getVideoPlayback", "/video/:fileUploadId/playback")
      .setPath(FileUploadIdPath)
      .addSuccess(VideoPlaybackSchema),
  )
  .add(
    HttpApiEndpoint.get("getVideoTranscript", "/video/:fileUploadId/transcript")
      .setPath(FileUploadIdPath)
      .addSuccess(VideoTranscriptSchema),
  )
  .add(
    HttpApiEndpoint.get("getVideoThumbnail", "/video/:fileUploadId/thumbnail")
      .setPath(FileUploadIdPath)
      .setUrlParams(VideoThumbnailQuerySchema),
  )
  .addError(NotFoundError)
  .addError(NotAllowedError)
  .addError(GenericError)
  .addError(RateLimitError)
  .addError(DbError)
  .addError(HttpApiError.ServiceUnavailable)
  .middleware(PaidMiddleware);

export const MuxWebhookApi = HttpApiGroup.make("MuxWebhook").add(
  HttpApiEndpoint.post("muxWebhook", "/integrations/mux/webhook")
    .addSuccess(WebhookAccepted)
    .addError(WebhookSignatureError)
    .addError(WebhookPayloadError)
    .addError(HttpApiError.ServiceUnavailable),
);

export const Api = HttpApi.make("Api")
  .add(AssetApi)
  .add(LinkAssetsApi)
  .add(ScreenStudioEmbedApi)
  .add(FileApi)
  .add(WorkspaceApi)
  .add(MemberApi)
  .add(OnboardingApi)
  .add(OrganisationApi)
  .add(TeamApi)
  .add(CustomEmojiApi)
  .add(AppStreamApi)
  .add(ZeroApi)
  .add(UserApi)
  .add(InviteApi)
  .add(ChatApi)
  .add(ChatTasksApi)
  .add(SearchApi)
  .add(IntegrationApi)
  .add(IntegrationWebhookApi)
  .add(CallApi)
  .add(CallGuestApi)
  .add(CallRsvpApi)
  .add(CallRecapApi)
  .add(ShareViewerApi)
  .add(LiveKitWebhookApi)
  .add(VideoUploadsApi)
  .add(VideosApi)
  .add(MuxWebhookApi)
  .add(SlackImportApi);

export const ClientApi = HttpApi.make("Api")
  .add(AssetApi)
  .add(LinkAssetsApi)
  .add(FileApi)
  .add(WorkspaceApi)
  .add(MemberApi)
  .add(OnboardingApi)
  .add(OrganisationApi)
  .add(TeamApi)
  .add(CustomEmojiApi)
  .add(AppStreamApi)
  .add(UserApi)
  .add(InviteApi)
  .add(ChatApi)
  .add(ChatTasksApi)
  .add(SearchApi)
  .add(IntegrationApi)
  .add(CallApi)
  .add(VideoUploadsApi)
  .add(VideosApi);
