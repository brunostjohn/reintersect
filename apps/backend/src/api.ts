import {
  HttpApi,
  HttpApiGroup,
  HttpApiEndpoint,
  HttpApiSchema,
  Multipart,
  HttpApiError,
} from "@effect/platform";
import { Schema } from "effect";
import { AuthMiddleware, OrgMiddleware, PaidMiddleware } from "./middleware/definitions";
import {
  DbError,
  GenericError,
  MemberHasNoAccessToAssetError,
  NotFoundError,
  HashError,
  UnauthorizedError,
  BetterAuthError,
  PosthogError,
  S3Error,
  MeilisearchError,
} from "./errors";
import { UserSchema } from "./middleware/definitions";
import { AssertionError } from "./effectUtils";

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

export const Api = HttpApi.make("Api")
  .add(AssetApi)
  .add(WorkspaceApi)
  .add(MemberApi)
  .add(OnboardingApi)
  .add(OrganisationApi)
  .add(TeamApi)
  .add(ZeroApi);
