import {
  HttpApi,
  HttpApiEndpoint,
  HttpApiError,
  HttpApiGroup,
  HttpApiSchema,
  Multipart,
} from "@effect/platform";
import {
  AssertionError,
  GenericError,
  MeilisearchError,
  NotFoundError,
  PosthogError,
  RedisError,
  S3Error,
} from "@reintersect/effect/errors";
import { Schema } from "effect";
import {
  BetterAuthError,
  DbError,
  HashError,
  MemberHasNoAccessToAssetError,
  UnauthorizedError,
} from "@/errors";
import {
  AuthMiddleware,
  MemberSchema,
  OrgMiddleware,
  OrgSchema,
  PaidMiddleware,
  SessionSchema,
  UserSchema,
} from "@/middleware/definitions";
import { SubscriptionSchema, TokenHashSchema, TokenSchema } from "@/schema";

export const AssetApi = HttpApiGroup.make("Assets")
  .add(
    HttpApiEndpoint.get("getAsset", "/asset/:type/*")
      .setPath(
        Schema.Struct({
          type: Schema.Literal("banner"),
        }),
      )
      .addError(MemberHasNoAccessToAssetError)
      .addError(DbError)
      .addError(S3Error),
  )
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
            firstName: Schema.OptionFromUndefinedOr(Schema.String),
            lastName: Schema.OptionFromUndefinedOr(Schema.String),
            email: Schema.OptionFromUndefinedOr(Schema.String),
            image: Schema.OptionFromUndefinedOr(Multipart.FilesSchema),
            subtitle: Schema.OptionFromUndefinedOr(Schema.String),
          }),
        ),
      )
      .addError(PosthogError)
      .addError(S3Error)
      .addError(GenericError)
      .addError(DbError)
      .addError(MeilisearchError)
      .addError(AssertionError)
      .addError(HttpApiError.HttpApiDecodeError),
  )
  .add(
    HttpApiEndpoint.patch("updateMemberImage", "/member/me/image")
      .setPayload(
        HttpApiSchema.Multipart(
          Schema.Struct({
            image: Multipart.FilesSchema,
          }),
        ),
      )
      .addError(PosthogError)
      .addError(S3Error)
      .addError(GenericError)
      .addError(DbError)
      .addError(MeilisearchError)
      .addError(AssertionError)
      .addError(HttpApiError.HttpApiDecodeError),
  )
  .middleware(PaidMiddleware);

export const OnboardingApi = HttpApiGroup.make("Onboarding").add(
  HttpApiEndpoint.post("onboardingYou", "/onboarding/you")
    .setPayload(
      HttpApiSchema.Multipart(
        Schema.Struct({
          firstName: Schema.String,
          lastName: Schema.String,
          image: Schema.OptionFromUndefinedOr(Multipart.FilesSchema),
        }),
      ),
    )
    .addSuccess(UserSchema)
    .addError(UnauthorizedError)
    .addError(PosthogError)
    .addError(S3Error)
    .addError(BetterAuthError)
    .addError(GenericError)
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
      ),
    ),
  )
  .addError(BetterAuthError)
  .addError(DbError)
  .addError(PosthogError)
  .addError(S3Error)
  .addError(GenericError)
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
        ),
      )
      .addError(DbError)
      .addError(NotFoundError)
      .addError(GenericError)
      .addError(S3Error)
      .addError(MeilisearchError)
      .addError(PosthogError)
      .addError(HttpApiError.HttpApiDecodeError),
  )
  .middleware(PaidMiddleware);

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

export const PartialAuthData = Schema.Struct({
  _tag: Schema.Literal("Partial"),
  session: SessionSchema,
  user: UserSchema,
});

export const FullAuthData = Schema.Struct({
  _tag: Schema.Literal("Full"),
  session: SessionSchema,
  user: UserSchema,
  org: OrgSchema,
  member: MemberSchema,
  featurebase: TokenSchema,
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

export const TestApi = HttpApiGroup.make("Test")
  .add(
    HttpApiEndpoint.post("createTestMember", "/test/create-member")
      .setPayload(
        Schema.Struct({
          email: Schema.String,
          firstName: Schema.String,
          lastName: Schema.String,
          organizationId: Schema.String,
        }),
      )
      .addSuccess(Schema.Struct({ email: Schema.String }))
      .addError(UnauthorizedError)
      .addError(GenericError),
  )
  .add(
    HttpApiEndpoint.post("createTestBareUser", "/test/create-bare-user")
      .setPayload(Schema.Struct({ email: Schema.String }))
      .addSuccess(Schema.Struct({ email: Schema.String }))
      .addError(UnauthorizedError)
      .addError(GenericError),
  )
  .add(
    HttpApiEndpoint.post("createTestInvite", "/test/create-invite")
      .setPayload(
        Schema.Struct({
          email: Schema.String,
          organizationId: Schema.String,
          inviterId: Schema.String,
          expiresAt: Schema.optional(Schema.Number),
        }),
      )
      .addSuccess(
        Schema.Struct({
          id: Schema.String,
          email: Schema.String,
          organizationId: Schema.String,
          expiresAt: Schema.Number,
        }),
      )
      .addError(UnauthorizedError)
      .addError(GenericError),
  )
  .add(
    HttpApiEndpoint.post("expireTestInvite", "/test/expire-invite")
      .setPayload(Schema.Struct({ id: Schema.String }))
      .addSuccess(Schema.Struct({ id: Schema.String }))
      .addError(UnauthorizedError)
      .addError(GenericError),
  )
  .add(
    HttpApiEndpoint.post("acceptTestWaitlist", "/test/accept-waitlist")
      .setPayload(Schema.Struct({ email: Schema.String }))
      .addSuccess(Schema.Struct({ email: Schema.String }))
      .addError(UnauthorizedError)
      .addError(GenericError),
  )
  .add(
    HttpApiEndpoint.post("getTestInviteByEmail", "/test/get-invite-by-email")
      .setPayload(Schema.Struct({ email: Schema.String }))
      .addSuccess(
        Schema.Struct({
          id: Schema.String,
          email: Schema.String,
          organizationId: Schema.String,
          expiresAt: Schema.Number,
        }),
      )
      .addError(UnauthorizedError)
      .addError(GenericError),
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
        orgLogo: Schema.NullOr(Schema.String),
        inviterName: Schema.String,
        inviterImage: Schema.NullOr(Schema.String),
        expiresAt: Schema.Number,
      }),
    )
    .addError(DbError)
    .addError(NotFoundError),
);

const BaseApi = HttpApi.make("Api")
  .add(AssetApi)
  .add(WorkspaceApi)
  .add(MemberApi)
  .add(OnboardingApi)
  .add(OrganisationApi)
  .add(TeamApi)
  .add(ZeroApi)
  .add(UserApi)
  .add(InviteApi);

// Evil: im coming back for you!
export const Api =
  typeof process !== "undefined" && process?.env?.IN_PLAYWRIGHT ? BaseApi.add(TestApi) : BaseApi;
