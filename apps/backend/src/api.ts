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
import {
  CodingReviewEventsQuery,
  CodingReviewFileQuery,
  CodingReviewFileResponse,
  CodingReviewPatchesRequest,
  CodingReviewPatchesResponse,
  CodingReviewQuery,
  CodingReviewResponse,
} from "@reintersect/effect/codingReview";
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
  ConnectAlreadyConnectedError,
  ConnectCircleReadOnlyError,
  ConnectConversionUnavailableError,
  ConnectDisabledError,
  ConnectDiscordChannelUnavailableError,
  ConnectDiscordHandoffInvalidError,
  ConnectDiscordInstallationRevokedError,
  ConnectInviteInvalidError,
  ConnectLinkInvalidError,
  ConnectSlackChannelUnavailableError,
  ConnectSlackInstallationRevokedError,
  ConnectViewItemNotFoundError,
  ConnectViewNotOnRosterError,
  ConnectViewSignInRequiredError,
  GenericError,
  InvalidTiptapContentError,
  MeilisearchError,
  ModelCredentialsMissingError,
  ModelNotAvailableError,
  NotAllowedError,
  NotFoundError,
  PosthogError,
  PublicLinkUnavailableError,
  RateLimitError,
  ReasoningEffortUnsupportedError,
  RedisError,
  S3Error,
  SlackOAuthHandoffInvalidError,
  WebhookPayloadError,
  WebhookSignatureError,
} from "@reintersect/effect/errors";
import { IMAGE_VARIANT_FORMATS } from "@reintersect/effect/imageVariants";
import {
  CallChatCustomEmoji,
  CallChatReactionEmoji,
  CallChatReactionSummary,
  CallLiveSchema,
  CallPreconnectCapture,
  CallRelationshipsSchema,
  CircleRelationshipsQuerySchema,
  CircleRelationshipsSchema,
  ConnectChatProviderSchema,
  ConnectInviteInfoSchema,
  ConnectViewCallRecapSchema,
  ConnectViewChatPageSchema,
  ConnectViewCircleSchema,
  ConnectViewConversationPageSchema,
  ConnectViewConversationSchema,
  ConnectViewGatePurposeSchema,
  ConnectViewGateSchema,
  ConnectViewHandoffSchema,
  ConnectViewOpenedSchema,
  ConnectViewReplyPageSchema,
  ConnectViewSessionSchema,
  ConnectViewSignInBindingSchema,
  ConnectViewStartSchema,
  Cuid2Schema,
  DiscordChooseChannelPayloadSchema,
  DiscordInstallChannelsSchema,
  DiscordInteractionAckSchema,
  MemberBannerAccentSchema,
  ModelProviderSchema,
  ReasoningEffort,
  SlackCommandResponseSchema,
  SlackEventsResponseSchema,
  UlidSchema,
  ValidUIMessage,
} from "@reintersect/effect/schema";
import { ScreenStudioShareIdSchema } from "@reintersect/effect/schema/embeds";
import {
  PublicLinkSchema,
  PublicRecapResponseSchema,
  PublicRsvpResponseSchema,
} from "@reintersect/effect/types";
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
  InviteCodeInvalidError,
  MemberHasNoAccessToAssetError,
  UnauthorizedError,
  WorkspaceAccessRequiredError,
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
import { PassportUnavailableError } from "#passport/errors";
import {
  CallPreconnectAudioInvalidError,
  CallPreconnectRefusedError,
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
import { AgentItemOutputSchema } from "#schema/agentItemOutputs";
import { AgentTaskChunksQuerySchema, AgentTaskOutputPageSchema } from "#schema/agentTasks";
import {
  CallContextSchema,
  MemberProfileNameSchema,
  PassportEligibilitySchema,
  PassportSchema,
  SearchAnswerQuerySchema,
  SearchAnswerSchema,
  SearchSettledSchema,
  SubscriptionSchema,
  TokenHashSchema,
  TokenSchema,
} from "#schema/index";
import { ShareViewerCallSchema, ShareViewerSchema } from "#schema/shareViewer";
import {
  DroppedStagedMessageSchema,
  MarkedStagedMessageFailedSchema,
  MarkStagedMessageFailedPayload,
  PublishedStagedMessageSchema,
  PublishStagedMessagePayload,
  StagedMessagePath,
} from "#schema/stagedMessages";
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

export const UpdateMemberBannerPayload = Schema.Struct({
  banner: Multipart.FilesSchema,
  accent: MemberBannerAccentSchema,
});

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
    HttpApiEndpoint.get("getMemberBanner", "/asset/member-banner/*")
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
            inviteCode: Schema.OptionFromUndefinedOr(Schema.String),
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
      .addError(InviteCodeInvalidError)
      .addError(WorkspaceAccessRequiredError)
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
  )
  .add(
    HttpApiEndpoint.patch("updateMemberBanner", "/member/me/banner")
      .setPayload(HttpApiSchema.Multipart(UpdateMemberBannerPayload, partsWithFilenamesAreFiles))
      .addError(PosthogError)
      .addError(S3Error)
      .addError(GenericError)
      .addError(BadRequestError)
      .addError(DbError)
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
      .addError(BadRequestError)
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
  workspaceAccess: Schema.Boolean,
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
  workspaceAccess: Schema.Boolean,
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

export const ConnectInviteApi = HttpApiGroup.make("ConnectInvite").add(
  HttpApiEndpoint.get("getConnectInvite", "/connect/invite/:token")
    .setPath(
      Schema.Struct({ token: Schema.String.pipe(Schema.minLength(1), Schema.maxLength(128)) }),
    )
    .addSuccess(ConnectInviteInfoSchema)
    .addError(ConnectInviteInvalidError, { status: 404 })
    .addError(DbError),
);

export const ConnectInviteClaimApi = HttpApiGroup.make("ConnectInviteClaim").add(
  HttpApiEndpoint.post("claimConnectInvite", "/connect/invite/:token/claim")
    .setPath(
      Schema.Struct({ token: Schema.String.pipe(Schema.minLength(1), Schema.maxLength(128)) }),
    )
    .addError(ConnectInviteInvalidError, { status: 404 })
    .addError(RateLimitError)
    .addError(DbError)
    .addError(HttpApiError.ServiceUnavailable),
);

const CONNECT_VIEW_PAGE_LIMIT = 100;

const CONNECT_VIEW_INDEX_CURSOR_PATTERN = /^\d{1,15}\.[A-Za-z0-9_-]{1,256}$/;

const CONNECT_VIEW_REPLY_CURSOR_PATTERN = /^(?:[0-9ABCDEFGHJKMNPQRSTVWXYZ]{26}){1,2}$/;

const ConnectViewPathSchema = Schema.Struct({
  connectionId: Schema.String.pipe(Schema.minLength(1), Schema.maxLength(64)),
  key: Schema.String.pipe(Schema.minLength(1), Schema.maxLength(128)),
});

const ConnectViewConversationPathSchema = Schema.Struct({
  ...ConnectViewPathSchema.fields,
  postId: Schema.String.pipe(Schema.minLength(1), Schema.maxLength(256)),
});

const ConnectViewCallPathSchema = Schema.Struct({
  ...ConnectViewConversationPathSchema.fields,
  callId: Schema.String.pipe(Schema.minLength(1), Schema.maxLength(64)),
});

const ConnectViewAssetPathSchema = Schema.Struct({
  connectionId: ConnectViewPathSchema.fields.connectionId,
  key: Schema.String.pipe(Schema.minLength(1), Schema.maxLength(128)),
  fileId: Schema.String.pipe(Schema.minLength(1), Schema.maxLength(64)),
});

const ConnectViewAroundSchema = Schema.String.pipe(Schema.pattern(/^[A-Za-z0-9_-]{1,256}$/));

const ConnectViewItemMediaPathSchema = Schema.Struct({
  connectionId: ConnectViewAssetPathSchema.fields.connectionId,
  key: ConnectViewAssetPathSchema.fields.key,
  itemId: ConnectViewAroundSchema,
});

const ConnectViewLimitSchema = Schema.NumberFromString.pipe(
  Schema.int(),
  Schema.between(1, CONNECT_VIEW_PAGE_LIMIT),
);

interface ConnectViewWindowParams {
  readonly cursor?: string;
  readonly direction?: string;
  readonly around?: string;
}

const isConnectViewWindow = ({ cursor, direction, around }: ConnectViewWindowParams) =>
  (cursor === undefined) === (direction === undefined) &&
  (cursor === undefined || around === undefined);

const ConnectViewIndexParamsSchema = Schema.Struct({
  cursor: Schema.optional(Schema.String.pipe(Schema.pattern(CONNECT_VIEW_INDEX_CURSOR_PATTERN))),
  direction: Schema.optional(Schema.Literal("older", "newer")),
  around: Schema.optional(ConnectViewAroundSchema),
  limit: Schema.optional(ConnectViewLimitSchema),
}).pipe(Schema.filter(isConnectViewWindow));

const ConnectViewReplyParamsSchema = Schema.Struct({
  cursor: Schema.optional(Schema.String.pipe(Schema.pattern(CONNECT_VIEW_REPLY_CURSOR_PATTERN))),
  direction: Schema.optional(Schema.Literal("forward", "backward")),
  around: Schema.optional(ConnectViewAroundSchema),
  limit: Schema.optional(ConnectViewLimitSchema),
}).pipe(Schema.filter(isConnectViewWindow));

const ConnectViewChatParamsSchema = Schema.Struct({
  cursor: Schema.optional(ConnectViewAroundSchema),
  direction: Schema.optional(Schema.Literal("forward", "backward")),
  around: Schema.optional(ConnectViewAroundSchema),
  conversation: Schema.optional(ConnectViewAroundSchema),
  limit: Schema.optional(ConnectViewLimitSchema),
}).pipe(Schema.filter(isConnectViewWindow));

export const ConnectViewApi = HttpApiGroup.make("ConnectView")
  .add(
    HttpApiEndpoint.get("circle", "/connect/view/:connectionId/:key/circle")
      .setPath(ConnectViewPathSchema)
      .addSuccess(ConnectViewCircleSchema)
      .addError(ConnectViewSignInRequiredError)
      .addError(ConnectViewNotOnRosterError),
  )
  .add(
    HttpApiEndpoint.get("conversations", "/connect/view/:connectionId/:key/conversations")
      .setPath(ConnectViewPathSchema)
      .setUrlParams(ConnectViewIndexParamsSchema)
      .addSuccess(ConnectViewConversationPageSchema)
      .addError(ConnectViewItemNotFoundError)
      .addError(ConnectViewSignInRequiredError)
      .addError(ConnectViewNotOnRosterError),
  )
  .add(
    HttpApiEndpoint.get("conversation", "/connect/view/:connectionId/:key/conversations/:postId")
      .setPath(ConnectViewConversationPathSchema)
      .addSuccess(ConnectViewConversationSchema)
      .addError(NotFoundError)
      .addError(ConnectViewSignInRequiredError)
      .addError(ConnectViewNotOnRosterError),
  )
  .add(
    HttpApiEndpoint.get("replies", "/connect/view/:connectionId/:key/conversations/:postId/replies")
      .setPath(ConnectViewConversationPathSchema)
      .setUrlParams(ConnectViewReplyParamsSchema)
      .addSuccess(ConnectViewReplyPageSchema)
      .addError(NotFoundError)
      .addError(ConnectViewItemNotFoundError)
      .addError(ConnectViewSignInRequiredError)
      .addError(ConnectViewNotOnRosterError),
  )
  .add(
    HttpApiEndpoint.get("chat", "/connect/view/:connectionId/:key/chat")
      .setPath(ConnectViewPathSchema)
      .setUrlParams(ConnectViewChatParamsSchema)
      .addSuccess(ConnectViewChatPageSchema)
      .addError(NotFoundError)
      .addError(ConnectViewItemNotFoundError)
      .addError(ConnectViewSignInRequiredError)
      .addError(ConnectViewNotOnRosterError),
  )
  .add(
    HttpApiEndpoint.get(
      "callRecap",
      "/connect/view/:connectionId/:key/conversations/:postId/calls/:callId",
    )
      .setPath(ConnectViewCallPathSchema)
      .addSuccess(ConnectViewCallRecapSchema)
      .addError(NotFoundError)
      .addError(ConnectViewSignInRequiredError)
      .addError(ConnectViewNotOnRosterError),
  )
  .add(
    HttpApiEndpoint.post("start", "/connect/view/:connectionId/:key/start")
      .setPath(ConnectViewPathSchema)
      .addSuccess(ConnectViewStartSchema)
      .addError(ConnectConversionUnavailableError)
      .addError(ConnectViewSignInRequiredError)
      .addError(ConnectViewNotOnRosterError),
  )
  .add(
    HttpApiEndpoint.post("opened", "/connect/view/:connectionId/:key/opened")
      .setPath(ConnectViewPathSchema)
      .setPayload(ConnectViewOpenedSchema)
      .addError(NotFoundError)
      .addError(ConnectViewSignInRequiredError)
      .addError(ConnectViewNotOnRosterError),
  )
  .add(
    HttpApiEndpoint.get("asset", "/connect/asset/:connectionId/:key/:fileId")
      .setPath(ConnectViewAssetPathSchema)
      .addError(NotFoundError)
      .addError(GenericError)
      .addError(S3Error),
  )
  .add(
    HttpApiEndpoint.get(
      "screenStudio",
      "/connect/screen-studio/:connectionId/:key/:itemId/:shareId/:media",
    )
      .setPath(
        Schema.Struct({
          ...ConnectViewItemMediaPathSchema.fields,
          shareId: ScreenStudioShareIdSchema,
          media: Schema.Literal("video", "poster"),
        }),
      )
      .addError(NotFoundError)
      .addError(ScreenStudioShareNotFound)
      .addError(ScreenStudioShareUnavailable),
  )
  .add(
    HttpApiEndpoint.get("linkImage", "/connect/link-image/:connectionId/:key/:itemId/:webPageId")
      .setPath(
        Schema.Struct({
          ...ConnectViewItemMediaPathSchema.fields,
          webPageId: ConnectViewAroundSchema,
        }),
      )
      .addError(NotFoundError)
      .addError(S3Error),
  )
  .addError(ConnectLinkInvalidError, { status: 404 })
  .addError(RateLimitError)
  .addError(DbError)
  .addError(HttpApiError.ServiceUnavailable);

const ConnectRedirect = Schema.Undefined.annotations({ jsonSchema: { type: "undefined" } });

const ConnectOAuthCallbackParams = Schema.Struct({
  code: Schema.OptionFromUndefinedOr(Schema.String),
  state: Schema.OptionFromUndefinedOr(Schema.String),
  error: Schema.OptionFromUndefinedOr(Schema.String),
});

export const ConnectViewAuthApi = HttpApiGroup.make("ConnectViewAuth")
  .add(
    HttpApiEndpoint.get("gate", "/connect/view/:connectionId/:key/gate")
      .setPath(ConnectViewPathSchema)
      .setUrlParams(Schema.Struct({ purpose: ConnectViewGatePurposeSchema }))
      .addSuccess(ConnectViewGateSchema),
  )
  .add(
    HttpApiEndpoint.get("beginSignIn", "/connect/view/:connectionId/:key/auth/begin")
      .setPath(ConnectViewPathSchema)
      .setUrlParams(Schema.Struct({ binding: ConnectViewSignInBindingSchema }))
      .addSuccess(ConnectRedirect),
  )
  .add(
    HttpApiEndpoint.get("completeSignIn", "/connect/view/auth/:provider/callback")
      .setPath(Schema.Struct({ provider: ConnectChatProviderSchema }))
      .setUrlParams(ConnectOAuthCallbackParams)
      .addSuccess(ConnectRedirect),
  )
  .add(
    HttpApiEndpoint.post("redeemHandoff", "/connect/view/auth/handoff")
      .setPayload(ConnectViewHandoffSchema)
      .addSuccess(ConnectViewSessionSchema)
      .addError(ConnectViewSignInRequiredError)
      .addError(ConnectViewNotOnRosterError),
  )
  .add(
    HttpApiEndpoint.post("signOut", "/connect/view/:connectionId/:key/auth/signout").setPath(
      ConnectViewPathSchema,
    ),
  )
  .addError(ConnectLinkInvalidError, { status: 404 })
  .addError(RateLimitError)
  .addError(DbError)
  .addError(HttpApiError.ServiceUnavailable);

const ConnectAvatarPathSegment = Schema.String.pipe(Schema.minLength(1), Schema.maxLength(128));

export const ConnectAvatarApi = HttpApiGroup.make("ConnectAvatar").add(
  HttpApiEndpoint.get("getConnectAvatar", "/connect/avatar/:actorId/:key")
    .setPath(Schema.Struct({ actorId: ConnectAvatarPathSegment, key: ConnectAvatarPathSegment }))
    .setUrlParams(Schema.Struct({ f: Schema.optional(Schema.Literal(...IMAGE_VARIANT_FORMATS)) }))
    .addError(NotFoundError)
    .addError(DbError)
    .addError(S3Error),
);

const ConnectInviteTokenSchema = Schema.String.pipe(Schema.minLength(1), Schema.maxLength(128));

const ConnectInstallNoncePath = Schema.Struct({
  nonce: Schema.String.pipe(Schema.minLength(1), Schema.maxLength(128)),
});

const SlackChannelIdSchema = Schema.String.pipe(
  Schema.pattern(/^[CG][A-Z0-9]+$/),
  Schema.maxLength(32),
);

const SlackInstallChannelSchema = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
  isPrivate: Schema.Boolean,
  isMember: Schema.Boolean,
  memberCount: Schema.optional(Schema.Number),
});

export const ConnectSlackPublicApi = HttpApiGroup.make("ConnectSlackPublic")
  .add(
    HttpApiEndpoint.get("connectSlackOAuthCallback", "/connect/slack/oauth/callback")
      .setUrlParams(ConnectOAuthCallbackParams)
      .addSuccess(ConnectRedirect)
      .addError(HttpApiError.HttpApiDecodeError),
  )
  .add(
    HttpApiEndpoint.post("beginConnectSlackInstall", "/connect/slack/install/begin")
      .setPayload(Schema.Struct({ token: ConnectInviteTokenSchema }))
      .addSuccess(Schema.Struct({ authorizeUrl: Schema.String }))
      .addError(ConnectInviteInvalidError, { status: 404 })
      .addError(ConnectAlreadyConnectedError, { status: 409 })
      .addError(RateLimitError)
      .addError(DbError)
      .addError(HttpApiError.ServiceUnavailable),
  )
  .add(
    HttpApiEndpoint.get("listConnectSlackChannels", "/connect/slack/install/:nonce/channels")
      .setPath(ConnectInstallNoncePath)
      .addSuccess(
        Schema.Struct({
          installation: Schema.Struct({
            slackTeamName: Schema.String,
            slackTeamIconUrl: Schema.NullOr(Schema.String),
          }),
          channels: Schema.Array(SlackInstallChannelSchema),
        }),
      )
      .addError(SlackOAuthHandoffInvalidError, { status: 404 })
      .addError(ConnectSlackInstallationRevokedError, { status: 410 })
      .addError(RateLimitError)
      .addError(DbError)
      .addError(HttpApiError.ServiceUnavailable),
  )
  .add(
    HttpApiEndpoint.post("chooseConnectSlackChannel", "/connect/slack/install/:nonce/choose")
      .setPath(ConnectInstallNoncePath)
      .setPayload(Schema.Struct({ channelId: SlackChannelIdSchema }))
      .addSuccess(Schema.Struct({ readOnlyUrl: Schema.String, channelName: Schema.String }))
      .addError(SlackOAuthHandoffInvalidError, { status: 404 })
      .addError(ConnectSlackInstallationRevokedError, { status: 410 })
      .addError(ConnectInviteInvalidError, { status: 404 })
      .addError(ConnectSlackChannelUnavailableError, { status: 409 })
      .addError(ConnectAlreadyConnectedError, { status: 409 })
      .addError(RateLimitError)
      .addError(DbError)
      .addError(HttpApiError.ServiceUnavailable),
  );

export const ConnectDiscordPublicApi = HttpApiGroup.make("ConnectDiscordPublic")
  .add(
    HttpApiEndpoint.get("connectDiscordOAuthCallback", "/connect/discord/oauth/callback")
      .setUrlParams(ConnectOAuthCallbackParams)
      .addSuccess(ConnectRedirect)
      .addError(HttpApiError.HttpApiDecodeError),
  )
  .add(
    HttpApiEndpoint.post("beginConnectDiscordInstall", "/connect/discord/install/begin")
      .setPayload(Schema.Struct({ inviteToken: ConnectInviteTokenSchema }))
      .addSuccess(Schema.Struct({ authorizeUrl: Schema.String }))
      .addError(ConnectInviteInvalidError, { status: 404 })
      .addError(ConnectDisabledError, { status: 403 })
      .addError(ConnectAlreadyConnectedError, { status: 409 })
      .addError(RateLimitError)
      .addError(DbError)
      .addError(HttpApiError.ServiceUnavailable),
  )
  .add(
    HttpApiEndpoint.get("listConnectDiscordChannels", "/connect/discord/install/:nonce/channels")
      .setPath(ConnectInstallNoncePath)
      .addSuccess(DiscordInstallChannelsSchema)
      .addError(ConnectDiscordHandoffInvalidError)
      .addError(ConnectDiscordInstallationRevokedError)
      .addError(RateLimitError)
      .addError(DbError)
      .addError(HttpApiError.ServiceUnavailable),
  )
  .add(
    HttpApiEndpoint.post("chooseConnectDiscordChannel", "/connect/discord/install/:nonce/choose")
      .setPath(ConnectInstallNoncePath)
      .setPayload(DiscordChooseChannelPayloadSchema)
      .addSuccess(Schema.Struct({ readOnlyUrl: Schema.String, channelName: Schema.String }))
      .addError(ConnectDiscordHandoffInvalidError)
      .addError(ConnectDiscordInstallationRevokedError)
      .addError(ConnectInviteInvalidError, { status: 404 })
      .addError(ConnectDiscordChannelUnavailableError)
      .addError(ConnectAlreadyConnectedError, { status: 409 })
      .addError(RateLimitError)
      .addError(DbError)
      .addError(HttpApiError.ServiceUnavailable),
  );

export const ConnectSlackEventsApi = HttpApiGroup.make("ConnectSlackEvents")
  .add(
    HttpApiEndpoint.post("connectSlackEvents", "/connect/slack/events")
      .addSuccess(SlackEventsResponseSchema)
      .addError(WebhookSignatureError)
      .addError(WebhookPayloadError)
      .addError(HttpApiError.ServiceUnavailable),
  )
  .add(
    HttpApiEndpoint.post("connectSlackCommands", "/connect/slack/commands")
      .addSuccess(SlackCommandResponseSchema)
      .addError(WebhookSignatureError)
      .addError(WebhookPayloadError)
      .addError(HttpApiError.ServiceUnavailable),
  )
  .add(
    HttpApiEndpoint.post("connectSlackInteractions", "/connect/slack/interactions")
      .addSuccess(Schema.Undefined.annotations({ jsonSchema: { type: "undefined" } }))
      .addError(WebhookSignatureError)
      .addError(WebhookPayloadError)
      .addError(HttpApiError.ServiceUnavailable),
  );

export const ConnectDiscordInteractionsApi = HttpApiGroup.make("ConnectDiscordInteractions").add(
  HttpApiEndpoint.post("connectDiscordInteractions", "/connect/discord/interactions")
    .addSuccess(DiscordInteractionAckSchema)
    .addError(WebhookSignatureError)
    .addError(WebhookPayloadError)
    .addError(HttpApiError.ServiceUnavailable),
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
    HttpApiEndpoint.get("codingReview", "/chat/:id/review")
      .setPath(Schema.Struct({ id: Schema.String }))
      .setUrlParams(CodingReviewQuery)
      .addSuccess(CodingReviewResponse)
      .addError(GenericError)
      .addError(UnauthorizedError)
      .addError(NotFoundError)
      .middleware(PaidMiddleware),
  )
  .add(
    HttpApiEndpoint.post("codingReviewPatches", "/chat/:id/review/patches")
      .setPath(Schema.Struct({ id: Schema.String }))
      .setPayload(CodingReviewPatchesRequest)
      .addSuccess(CodingReviewPatchesResponse)
      .addError(GenericError)
      .addError(UnauthorizedError)
      .addError(NotFoundError)
      .middleware(PaidMiddleware),
  )
  .add(
    HttpApiEndpoint.get("codingReviewFile", "/chat/:id/review/file")
      .setPath(Schema.Struct({ id: Schema.String }))
      .setUrlParams(CodingReviewFileQuery)
      .addSuccess(CodingReviewFileResponse)
      .addError(GenericError)
      .addError(UnauthorizedError)
      .addError(NotFoundError)
      .middleware(PaidMiddleware),
  )
  .add(
    HttpApiEndpoint.get("codingReviewEvents", "/chat/:id/review/events")
      .setPath(Schema.Struct({ id: Schema.String }))
      .setUrlParams(CodingReviewEventsQuery)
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
    HttpApiEndpoint.post("agentSessionReset", "/chat/:id/agent-session/reset")
      .setPath(Schema.Struct({ id: Schema.String }))
      .addSuccess(Schema.Void)
      .addError(GenericError)
      .addError(UnauthorizedError)
      .addError(NotFoundError)
      .addError(NotAllowedError)
      .middleware(PaidMiddleware),
  )
  .add(
    HttpApiEndpoint.get("chatItemOutput", "/chat/:id/items/:itemId/output")
      .setPath(Schema.Struct({ id: Schema.String, itemId: Schema.String }))
      .addSuccess(AgentItemOutputSchema)
      .addError(GenericError)
      .addError(UnauthorizedError)
      .addError(NotFoundError)
      .middleware(PaidMiddleware),
  );

export const ChatTasksApi = HttpApiGroup.make("ChatTasks").add(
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
    HttpApiEndpoint.post("searchAnswerStream", "/search/answer/stream")
      .setPayload(Schema.Struct({ query: SearchAnswerQuerySchema }))
      .addSuccess(
        Schema.String.pipe(
          HttpApiSchema.withEncoding({ kind: "Text", contentType: "text/event-stream" }),
        ),
      )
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

export const PassportApi = HttpApiGroup.make("Passport")
  .add(HttpApiEndpoint.get("getPassport", "/passport").addSuccess(PassportSchema))
  .add(
    HttpApiEndpoint.get("getPassportEligibility", "/passport/eligibility").addSuccess(
      PassportEligibilitySchema,
    ),
  )
  .addError(PassportUnavailableError)
  .addError(DbError)
  .middleware(PaidMiddleware);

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
    .addError(UnauthorizedError)
    .addError(DbError)
    .addError(RedisError)
    .addError(HttpApiError.HttpApiDecodeError)
    .addError(IntegrationError)
    .addError(GenericError),
);

export const SlackOAuthCallbackApi = HttpApiGroup.make("SlackOAuthCallback").add(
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

export const DiscordInstallCallbackApi = HttpApiGroup.make("DiscordInstallCallback").add(
  HttpApiEndpoint.get("discordInstallCallback", "/chat-import/discord/install/callback")
    .setUrlParams(
      Schema.Struct({
        code: Schema.OptionFromUndefinedOr(Schema.String),
        state: Schema.OptionFromUndefinedOr(Schema.String),
        error: Schema.OptionFromUndefinedOr(Schema.String),
        permissions: Schema.OptionFromUndefinedOr(Schema.String),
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

const CallParticipantKind = Schema.Literal("member", "guest", "agent", "external", "voice");

const CallChatMessage = Schema.Struct({
  id: Schema.String,
  participantId: Schema.String,
  kind: CallParticipantKind,
  memberId: Schema.NullOr(Schema.String),
  name: Schema.String,
  workspaceName: Schema.optional(Schema.String),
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

const CallJoinedGrant = Schema.extend(
  CallJoinGrant,
  Schema.Struct({ participantId: Schema.String }),
);

const CallMemberJoinedGrant = Schema.extend(
  CallJoinedGrant,
  Schema.Struct({ roomDevice: Schema.Boolean }),
);

const CallJoinParams = Schema.Struct({ roomDevice: Schema.optional(Schema.BooleanFromString) });

const CallConnectedBody = Schema.Struct({
  participantSid: Schema.String.pipe(Schema.pattern(/^PA_\w+$/)),
});

const ConnectedCallPath = Schema.Struct({ mirrorId: Schema.String });

const CallPreconnectCaptureParams = Schema.Struct({
  durationMs: Schema.compose(Schema.NumberFromString, CallPreconnectCapture.fields.durationMs),
  rttMs: Schema.compose(Schema.NumberFromString, CallPreconnectCapture.fields.rttMs),
});

export const CallApi = HttpApiGroup.make("Calls")
  .add(
    HttpApiEndpoint.post("joinCall", "/calls/:callId/join")
      .setPath(CallPath)
      .setUrlParams(CallJoinParams)
      .addSuccess(CallMemberJoinedGrant)
      .addError(CallNotJoinableError)
      .addError(AnotherCallLiveError)
      .addError(CallsConfigurationError),
  )
  .add(
    HttpApiEndpoint.post("connectedToCall", "/calls/:callId/connected")
      .setPath(CallPath)
      .setPayload(CallConnectedBody)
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
    HttpApiEndpoint.post("markCallPromiseNudged", "/calls/:callId/promises/:memoryId/nudged")
      .setPath(Schema.extend(CallPath, Schema.Struct({ memoryId: Schema.String })))
      .addSuccess(Schema.Void, { status: 204 })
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
    HttpApiEndpoint.post("startCallPreconnect", "/calls/:callId/preconnect/start")
      .setPath(CallPath)
      .addSuccess(Schema.Void, { status: 204 })
      .addError(CallPreconnectRefusedError),
  )
  .add(
    HttpApiEndpoint.put("uploadCallPreconnect", "/calls/:callId/preconnect")
      .setPath(CallPath)
      .setUrlParams(CallPreconnectCaptureParams)
      .setPayload(HttpApiSchema.Uint8Array({ contentType: "application/octet-stream" }))
      .addSuccess(Schema.Void, { status: 204 })
      .addError(CallPreconnectRefusedError)
      .addError(CallPreconnectAudioInvalidError),
  )
  .add(
    HttpApiEndpoint.del("deleteCallRecap", "/calls/:callId/recap")
      .setPath(CallPath)
      .addSuccess(Schema.Struct({ recapDeletedAt: Schema.Number }))
      .addError(CallRecapNotDeletableError),
  )
  .add(
    HttpApiEndpoint.post("joinConnectedCall", "/calls/connected/:mirrorId/join")
      .setPath(ConnectedCallPath)
      .addSuccess(CallJoinedGrant)
      .addError(CallNotJoinableError)
      .addError(AnotherCallLiveError)
      .addError(CallsConfigurationError),
  )
  .add(
    HttpApiEndpoint.post("connectedToConnectedCall", "/calls/connected/:mirrorId/connected")
      .setPath(ConnectedCallPath)
      .setPayload(CallConnectedBody)
      .addSuccess(Schema.Struct({})),
  )
  .add(
    HttpApiEndpoint.post("endConnectedCall", "/calls/connected/:mirrorId/end")
      .setPath(ConnectedCallPath)
      .addSuccess(Schema.Struct({ status: Schema.Literal("ended") })),
  )
  .add(
    HttpApiEndpoint.get("listConnectedCallChat", "/calls/connected/:mirrorId/chat")
      .setPath(ConnectedCallPath)
      .setUrlParams(CallChatCursor)
      .addSuccess(CallChatPage),
  )
  .add(
    HttpApiEndpoint.post("postConnectedCallChat", "/calls/connected/:mirrorId/chat")
      .setPath(ConnectedCallPath)
      .setPayload(CallChatBody)
      .addSuccess(CallChatMessage)
      .addError(CallChatMessageInvalidError)
      .addError(CallChatClosedError),
  )
  .add(
    HttpApiEndpoint.post(
      "toggleConnectedCallChatReaction",
      "/calls/connected/:mirrorId/chat/:messageId/reactions",
    )
      .setPath(Schema.extend(ConnectedCallPath, CallChatMessagePath))
      .setPayload(CallChatReactionBody)
      .addSuccess(CallChatReactions)
      .addError(CallChatMessageNotFoundError)
      .addError(CallChatReactionInvalidError)
      .addError(CallChatClosedError),
  )
  .addError(CallNotFoundError)
  .addError(CallAccessDeniedError)
  .addError(ConnectCircleReadOnlyError, { status: 409 })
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

const PublicLinkTokenPath = Schema.Struct({ token: Schema.String });

export const PublicLinksApi = HttpApiGroup.make("PublicLinks")
  .add(
    HttpApiEndpoint.get("getPublicLink", "/public-links/:token")
      .setPath(PublicLinkTokenPath)
      .addSuccess(PublicLinkSchema),
  )
  .add(
    HttpApiEndpoint.get("getPublicLinkFile", "/public-links/:token/files/:fileId")
      .setPath(
        Schema.Struct({
          ...PublicLinkTokenPath.fields,
          fileId: Schema.String.pipe(Schema.minLength(1), Schema.maxLength(64)),
        }),
      )
      .addError(NotFoundError)
      .addError(S3Error),
  )
  .add(
    HttpApiEndpoint.post("recordPublicLinkOpen", "/public-links/:token/open")
      .setPath(PublicLinkTokenPath)
      .addSuccess(Schema.Void, { status: 204 }),
  )
  .add(
    HttpApiEndpoint.get("startPublicLinkConversion", "/public-links/:token/start").setPath(
      PublicLinkTokenPath,
    ),
  )
  .addError(PublicLinkUnavailableError)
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
  .add(
    HttpApiEndpoint.get("getShareViewerPublicLink", "/share-viewer/public-link/:token")
      .setPath(PublicLinkTokenPath)
      .addSuccess(ShareViewerCallSchema)
      .addError(RateLimitError),
  )
  .addError(DbError)
  .addError(HttpApiError.ServiceUnavailable)
  .middleware(AuthMiddleware);

const WorkspacePublicRecapSchema = Schema.Struct({
  callId: Schema.String,
  token: Schema.String,
  title: Schema.NullOr(Schema.String),
  sharedAt: Schema.DateTimeUtc,
  sharedBy: Schema.NullOr(
    Schema.Struct({
      memberId: Schema.String,
      name: Schema.String,
      image: Schema.NullOr(Schema.String),
      imageTransformedAt: Schema.NullOr(Schema.Number),
    }),
  ),
  circle: Schema.NullOr(
    Schema.Struct({ name: Schema.String, emoji: Schema.NullOr(Schema.String) }),
  ),
});

const WORKSPACE_PUBLIC_RECAPS_PAGE_LIMIT = 100;

const WORKSPACE_PUBLIC_RECAP_CURSOR_PATTERN = /^\d{1,15}\.[A-Za-z0-9_-]{1,64}$/;

const WorkspacePublicRecapsParamsSchema = Schema.Struct({
  cursor: Schema.optional(
    Schema.String.pipe(Schema.pattern(WORKSPACE_PUBLIC_RECAP_CURSOR_PATTERN)),
  ),
  limit: Schema.optional(
    Schema.NumberFromString.pipe(
      Schema.int(),
      Schema.between(1, WORKSPACE_PUBLIC_RECAPS_PAGE_LIMIT),
    ),
  ),
});

const WorkspacePublicRecapPageSchema = Schema.Struct({
  recaps: Schema.Array(WorkspacePublicRecapSchema),
  nextCursor: Schema.NullOr(Schema.String),
});

const WorkspacePublicLinkCountsSchema = Schema.Struct({
  links: Schema.NonNegativeInt,
  recaps: Schema.NonNegativeInt,
});

export const WorkspacePublicRecapsApi = HttpApiGroup.make("WorkspacePublicRecaps")
  .add(
    HttpApiEndpoint.get("listWorkspacePublicRecaps", "/workspace/public-recaps")
      .setUrlParams(WorkspacePublicRecapsParamsSchema)
      .addSuccess(WorkspacePublicRecapPageSchema),
  )
  .add(
    HttpApiEndpoint.get("countWorkspacePublicLinks", "/workspace/public-links/count").addSuccess(
      WorkspacePublicLinkCountsSchema,
    ),
  )
  .add(
    HttpApiEndpoint.post("stopWorkspacePublicRecap", "/workspace/public-recaps/:callId/stop")
      .setPath(Schema.Struct({ callId: Schema.String }))
      .addSuccess(Schema.Void, { status: 204 }),
  )
  .addError(NotAllowedError)
  .addError(DbError)
  .addError(HttpApiError.ServiceUnavailable)
  .middleware(OrgMiddleware);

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

export const VoiceClipRangeSchema = Schema.Struct({
  fileUploadId: Schema.String,
  startMs: Schema.Int,
  endMs: Schema.Int,
});

export const VOICE_SPEAKER_CLIPS_MAX = 3;

export const VoiceSpeakerClipSchema = Schema.Struct({
  clipId: Schema.String,
  startMs: Schema.Int,
  endMs: Schema.Int,
  speechMs: Schema.Int,
});

export const OwnVoiceStatus = Schema.Struct({ samples: Schema.Int });

export const VoiceSpeakerClipOwnerSchema = Schema.Union(
  Schema.Struct({ callParticipantId: Schema.String }).pipe(
    Schema.attachPropertySignature("_tag", "callParticipant"),
  ),
  Schema.Struct({ memoSpeakerId: Schema.String }).pipe(
    Schema.attachPropertySignature("_tag", "memoSpeaker"),
  ),
);

export const VoiceApi = HttpApiGroup.make("Voice")
  .add(
    HttpApiEndpoint.get("getVoiceClip", "/voice/clips/:clipId")
      .setPath(Schema.Struct({ clipId: Schema.String }))
      .addSuccess(VoiceClipRangeSchema),
  )
  .add(
    HttpApiEndpoint.get("listVoiceSpeakerClips", "/voice/speakers/clips")
      .setUrlParams(VoiceSpeakerClipOwnerSchema)
      .addSuccess(
        Schema.Array(VoiceSpeakerClipSchema).pipe(Schema.maxItems(VOICE_SPEAKER_CLIPS_MAX)),
      ),
  )
  .add(HttpApiEndpoint.get("getOwnVoice", "/voice/me").addSuccess(OwnVoiceStatus))
  .addError(NotFoundError)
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

export const PushTokenApi = HttpApiGroup.make("PushTokens")
  .add(
    HttpApiEndpoint.post("registerPushToken", "/push-tokens/register")
      .setPayload(
        Schema.Struct({
          expoPushToken: Schema.String.pipe(
            Schema.pattern(/^(ExponentPushToken|ExpoPushToken)\[[A-Za-z0-9_-]+\]$/),
          ),
          platform: Schema.Literal("ios", "android"),
          deviceName: Schema.OptionFromUndefinedOr(Schema.String.pipe(Schema.maxLength(255))),
        }),
      )
      .addSuccess(Schema.Struct({ id: Schema.String }))
      .addError(DbError)
      .addError(BetterAuthError)
      .addError(UnauthorizedError)
      .addError(HttpApiError.HttpApiDecodeError),
  )
  .add(
    HttpApiEndpoint.post("unregisterPushToken", "/push-tokens/unregister")
      .setPayload(Schema.Struct({ expoPushToken: Schema.String }))
      .addSuccess(Schema.Struct({ removed: Schema.Boolean }))
      .addError(DbError)
      .addError(HttpApiError.HttpApiDecodeError),
  )
  .middleware(AuthMiddleware);

export const StagedMessagesApi = HttpApiGroup.make("StagedMessages")
  .add(
    HttpApiEndpoint.post("publishStagedMessage", "/chat/staged/:messageId/publish")
      .setPath(StagedMessagePath)
      .setPayload(PublishStagedMessagePayload)
      .addSuccess(PublishedStagedMessageSchema),
  )
  .add(
    HttpApiEndpoint.post("dropStagedMessage", "/chat/staged/:messageId/drop")
      .setPath(StagedMessagePath)
      .addSuccess(DroppedStagedMessageSchema),
  )
  .add(
    HttpApiEndpoint.post("markStagedMessageFailed", "/chat/staged/:messageId/failed")
      .setPath(StagedMessagePath)
      .setPayload(MarkStagedMessageFailedPayload)
      .addSuccess(MarkedStagedMessageFailedSchema),
  )
  .addError(NotFoundError)
  .addError(NotAllowedError)
  .addError(BadRequestError)
  .addError(InvalidTiptapContentError)
  .addError(GenericError)
  .middleware(PaidMiddleware);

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
  .add(ConnectInviteApi)
  .add(ConnectInviteClaimApi)
  .add(ConnectViewApi)
  .add(ConnectViewAuthApi)
  .add(ConnectSlackPublicApi)
  .add(ConnectDiscordPublicApi)
  .add(ConnectSlackEventsApi)
  .add(ConnectDiscordInteractionsApi)
  .add(ConnectAvatarApi)
  .add(ChatApi)
  .add(ChatTasksApi)
  .add(StagedMessagesApi)
  .add(SearchApi)
  .add(PassportApi)
  .add(IntegrationApi)
  .add(IntegrationWebhookApi)
  .add(CallApi)
  .add(CallGuestApi)
  .add(CallRsvpApi)
  .add(CallRecapApi)
  .add(PublicLinksApi)
  .add(ShareViewerApi)
  .add(WorkspacePublicRecapsApi)
  .add(LiveKitWebhookApi)
  .add(VideoUploadsApi)
  .add(VideosApi)
  .add(VoiceApi)
  .add(MuxWebhookApi)
  .add(SlackOAuthCallbackApi)
  .add(DiscordInstallCallbackApi)
  .add(PushTokenApi);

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
  .add(ConnectInviteApi)
  .add(ConnectInviteClaimApi)
  .add(ConnectViewApi)
  .add(ConnectSlackPublicApi)
  .add(ConnectDiscordPublicApi)
  .add(ChatApi)
  .add(ChatTasksApi)
  .add(StagedMessagesApi)
  .add(SearchApi)
  .add(PassportApi)
  .add(IntegrationApi)
  .add(CallApi)
  .add(WorkspacePublicRecapsApi)
  .add(VideoUploadsApi)
  .add(VideosApi)
  .add(VoiceApi)
  .add(PushTokenApi);
