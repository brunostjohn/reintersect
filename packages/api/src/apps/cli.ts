import { HttpApiSchema } from "@effect/platform";
import { Schema } from "effect";
import { commonErrorFields } from "#errors/common";
import {
  ReintersectApiInvalidRequestError,
  ReintersectApiRateLimitExceededError,
} from "#errors/request";
import {
  ReintersectApiInternalServerError,
  ReintersectApiServiceUnavailableError,
  ReintersectApiUnknownError,
} from "#errors/service";
import { ReintersectDateSchema, ReintersectHttpUrlSchema } from "#schemas/primitives";
import { reintersectApiStrictAnnotations } from "#schemas/strict";
import { ReintersectAppIdSchema } from "./primitives";

export const REINTERSECT_CLI_HOST_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,62}$/;

export const REINTERSECT_CLI_USER_CODE_PATTERN =
  /^[BCDFGHJKLMNPQRSTVWXZ]{4}-[BCDFGHJKLMNPQRSTVWXZ]{4}$/;

export const ReintersectCliHostSchema = Schema.String.pipe(
  Schema.pattern(REINTERSECT_CLI_HOST_PATTERN),
);

export const ReintersectCliDeviceCodeSchema = Schema.String.pipe(
  Schema.pattern(/^[A-Za-z0-9_-]{32,128}$/),
);

export const ReintersectCliUserCodeSchema = Schema.String.pipe(
  Schema.pattern(REINTERSECT_CLI_USER_CODE_PATTERN),
);

export const ReintersectCliStartDevicePayloadSchema = Schema.Struct({
  host: ReintersectCliHostSchema,
}).annotations(reintersectApiStrictAnnotations);

export const ReintersectCliDeviceSchema = Schema.Struct({
  deviceCode: Schema.String,
  userCode: Schema.String,
  verificationUri: ReintersectHttpUrlSchema,
  verificationUriComplete: ReintersectHttpUrlSchema,
  interval: Schema.Int,
  expiresIn: Schema.Int,
});

export const ReintersectCliDeviceTokenPayloadSchema = Schema.Struct({
  deviceCode: ReintersectCliDeviceCodeSchema,
}).annotations(reintersectApiStrictAnnotations);

export const ReintersectCliMemberSchema = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
  email: Schema.String,
});

export const ReintersectCliWorkspaceSchema = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
});

export const ReintersectCliCredentialSchema = Schema.Struct({
  apiKey: Schema.Redacted(Schema.String),
  expiresAt: Schema.NullOr(ReintersectDateSchema),
  member: ReintersectCliMemberSchema,
  workspace: ReintersectCliWorkspaceSchema,
});

export const ReintersectCliMemberSessionSchema = Schema.Struct({
  kind: Schema.Literal("member"),
  member: ReintersectCliMemberSchema,
  workspace: ReintersectCliWorkspaceSchema,
});

export const ReintersectCliDeploySessionSchema = Schema.Struct({
  kind: Schema.Literal("deploy"),
  appId: ReintersectAppIdSchema,
  repository: Schema.String,
  ref: Schema.String,
  previewOnly: Schema.Boolean,
});

export const ReintersectCliSessionSchema = Schema.Union(
  ReintersectCliMemberSessionSchema,
  ReintersectCliDeploySessionSchema,
);

export class ReintersectCliAuthorizationPendingError extends Schema.TaggedError<ReintersectCliAuthorizationPendingError>()(
  "ReintersectCliAuthorizationPendingError",
  commonErrorFields,
  HttpApiSchema.annotations({ status: 400 }),
) {}

export class ReintersectCliSlowDownError extends Schema.TaggedError<ReintersectCliSlowDownError>()(
  "ReintersectCliSlowDownError",
  { ...commonErrorFields, interval: Schema.Int },
  HttpApiSchema.annotations({ status: 400 }),
) {}

export class ReintersectCliDeviceCodeExpiredError extends Schema.TaggedError<ReintersectCliDeviceCodeExpiredError>()(
  "ReintersectCliDeviceCodeExpiredError",
  commonErrorFields,
  HttpApiSchema.annotations({ status: 400 }),
) {}

export class ReintersectCliAccessDeniedError extends Schema.TaggedError<ReintersectCliAccessDeniedError>()(
  "ReintersectCliAccessDeniedError",
  commonErrorFields,
  HttpApiSchema.annotations({ status: 400 }),
) {}

const base = Schema.Union(
  ReintersectApiInvalidRequestError,
  ReintersectApiInternalServerError,
  ReintersectApiServiceUnavailableError,
  ReintersectApiUnknownError,
);

export const ReintersectCliStartDeviceError = Schema.Union(
  base,
  ReintersectApiRateLimitExceededError,
);

export const ReintersectCliPollDeviceError = Schema.Union(
  base,
  ReintersectCliAuthorizationPendingError,
  ReintersectCliSlowDownError,
  ReintersectCliDeviceCodeExpiredError,
  ReintersectCliAccessDeniedError,
);

export const ReintersectCliSessionError = base;
