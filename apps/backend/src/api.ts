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
  AssertionError,
  BadRequestError,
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
  Cuid2Schema,
  ModelProviderSchema,
  ReasoningEffort,
  UlidSchema,
  ValidUIMessage,
} from "@reintersect/effect/schema";
import {
  AppStreamAvatarToolkitSlugSchema,
  AppStreamAvatarUrlSchema,
  AppStreamNameSchema,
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
  VideoUploadFailedError,
  VideoUploadNotReceivedError,
  VideoUploadRejectedError,
} from "#routes/videos/errors";
import {
  MemberProfileNameSchema,
  SearchAnswerQuerySchema,
  SearchAnswerSchema,
  SearchSettledSchema,
  SubscriptionSchema,
  TokenHashSchema,
  TokenSchema,
} from "#schema/index";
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
      .setUrlParams(Schema.Struct({ wait: Schema.optional(Schema.String) }))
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
  .add(SearchApi)
  .add(IntegrationApi)
  .add(IntegrationWebhookApi)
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
  .add(SearchApi)
  .add(IntegrationApi)
  .add(VideoUploadsApi)
  .add(VideosApi);
