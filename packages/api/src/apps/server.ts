import type {
  ReintersectAppClientPrincipal,
  ReintersectAppDeveloperPrincipal,
  ReintersectAppInstallPrincipal,
  ReintersectAppPrincipal,
} from "./types";
import { HttpApiMiddleware, HttpApiSecurity } from "@effect/platform";
import { Context, Schema } from "effect";
import {
  ReintersectMemberIdSchema,
  ReintersectUserIdSchema,
  ReintersectWorkspaceIdSchema,
} from "#schemas/primitives";
import { reintersectApiStrictAnnotations } from "#schemas/strict";
import {
  ReintersectAppClientMiddlewareErrorSchema,
  ReintersectAppDeveloperMiddlewareErrorSchema,
  ReintersectAppMiddlewareErrorSchema,
} from "./errorUnions";
import {
  ReintersectAppBlockIdSchema,
  ReintersectAppIdSchema,
  ReintersectAppInstallIdSchema,
  ReintersectAppScopeSchema,
} from "./primitives";

const installFields = {
  installId: ReintersectAppInstallIdSchema,
  appId: ReintersectAppIdSchema,
  workspaceId: ReintersectWorkspaceIdSchema,
  scopes: Schema.Array(ReintersectAppScopeSchema),
} as const;

export const ReintersectAppInstallPrincipalSchema = Schema.Struct({
  kind: Schema.Literal("install"),
  ...installFields,
}).annotations(reintersectApiStrictAnnotations);

export const ReintersectAppInteractionPrincipalSchema = Schema.Struct({
  kind: Schema.Literal("interaction"),
  ...installFields,
  blockId: ReintersectAppBlockIdSchema,
}).annotations(reintersectApiStrictAnnotations);

export const ReintersectAppPrincipalSchema = Schema.Union(
  ReintersectAppInstallPrincipalSchema,
  ReintersectAppInteractionPrincipalSchema,
);

export const ReintersectAppDeveloperPrincipalSchema = Schema.Union(
  Schema.Struct({
    kind: Schema.Literal("member"),
    userId: ReintersectUserIdSchema,
    memberId: ReintersectMemberIdSchema,
    workspaceId: ReintersectWorkspaceIdSchema,
  }).annotations(reintersectApiStrictAnnotations),
  Schema.Struct({
    kind: Schema.Literal("deploy"),
    appId: ReintersectAppIdSchema,
    workspaceId: ReintersectWorkspaceIdSchema,
    repository: Schema.String,
    ref: Schema.String,
    sha: Schema.String,
    previewOnly: Schema.Boolean,
  }).annotations(reintersectApiStrictAnnotations),
  Schema.Struct({
    kind: Schema.Literal("agent"),
    userId: ReintersectUserIdSchema,
    memberId: ReintersectMemberIdSchema,
    workspaceId: ReintersectWorkspaceIdSchema,
    conversationId: Schema.String.pipe(Schema.minLength(1), Schema.maxLength(128)),
  }).annotations(reintersectApiStrictAnnotations),
);

export const ReintersectAppClientPrincipalSchema = Schema.Struct({
  appId: ReintersectAppIdSchema,
  clientId: Schema.String.pipe(Schema.minLength(1), Schema.maxLength(128)),
}).annotations(reintersectApiStrictAnnotations);

export class CurrentReintersectAppInstall extends Context.Tag(
  "@reintersect/contract/CurrentReintersectAppInstall",
)<CurrentReintersectAppInstall, ReintersectAppInstallPrincipal>() {}

export class CurrentReintersectAppPrincipal extends Context.Tag(
  "@reintersect/contract/CurrentReintersectAppPrincipal",
)<CurrentReintersectAppPrincipal, ReintersectAppPrincipal>() {}

export class CurrentReintersectAppDeveloper extends Context.Tag(
  "@reintersect/contract/CurrentReintersectAppDeveloper",
)<CurrentReintersectAppDeveloper, ReintersectAppDeveloperPrincipal>() {}

export class CurrentReintersectAppClient extends Context.Tag(
  "@reintersect/contract/CurrentReintersectAppClient",
)<CurrentReintersectAppClient, ReintersectAppClientPrincipal>() {}

export class ReintersectAppInstallMiddleware extends HttpApiMiddleware.Tag<ReintersectAppInstallMiddleware>()(
  "@reintersect/contract/ReintersectAppInstallMiddleware",
  {
    failure: ReintersectAppMiddlewareErrorSchema,
    provides: CurrentReintersectAppInstall,
    security: { bearer: HttpApiSecurity.bearer },
  },
) {}

export class ReintersectAppBlockMiddleware extends HttpApiMiddleware.Tag<ReintersectAppBlockMiddleware>()(
  "@reintersect/contract/ReintersectAppBlockMiddleware",
  {
    failure: ReintersectAppMiddlewareErrorSchema,
    provides: CurrentReintersectAppPrincipal,
    security: { bearer: HttpApiSecurity.bearer },
  },
) {}

export class ReintersectAppDeveloperMiddleware extends HttpApiMiddleware.Tag<ReintersectAppDeveloperMiddleware>()(
  "@reintersect/contract/ReintersectAppDeveloperMiddleware",
  {
    failure: ReintersectAppDeveloperMiddlewareErrorSchema,
    provides: CurrentReintersectAppDeveloper,
    security: { bearer: HttpApiSecurity.bearer },
  },
) {}

export class ReintersectAppClientMiddleware extends HttpApiMiddleware.Tag<ReintersectAppClientMiddleware>()(
  "@reintersect/contract/ReintersectAppClientMiddleware",
  {
    failure: ReintersectAppClientMiddlewareErrorSchema,
    provides: CurrentReintersectAppClient,
    security: { basic: HttpApiSecurity.basic },
  },
) {}
