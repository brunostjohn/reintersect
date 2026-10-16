import { HttpApiSchema } from "@effect/platform";
import { Schema } from "effect";
import { commonErrorFields, ReintersectApiValidationIssueSchema } from "#errors/common";
import { ReintersectMemberIdSchema } from "#schemas/primitives";
import {
  ReintersectAppBlockIdSchema,
  ReintersectAppIdSchema,
  ReintersectAppInstallIdSchema,
  ReintersectAppOpenScopeSchema,
  ReintersectAppRevisionSchema,
} from "./primitives";

export class ReintersectAppTokenMissingError extends Schema.TaggedError<ReintersectAppTokenMissingError>()(
  "ReintersectAppTokenMissingError",
  commonErrorFields,
  HttpApiSchema.annotations({ status: 401 }),
) {}

export class ReintersectAppTokenInvalidError extends Schema.TaggedError<ReintersectAppTokenInvalidError>()(
  "ReintersectAppTokenInvalidError",
  commonErrorFields,
  HttpApiSchema.annotations({ status: 401 }),
) {}

export class ReintersectAppInteractionExpiredError extends Schema.TaggedError<ReintersectAppInteractionExpiredError>()(
  "ReintersectAppInteractionExpiredError",
  commonErrorFields,
  HttpApiSchema.annotations({ status: 401 }),
) {}

export class ReintersectAppInteractionPendingError extends Schema.TaggedError<ReintersectAppInteractionPendingError>()(
  "ReintersectAppInteractionPendingError",
  commonErrorFields,
  HttpApiSchema.annotations({ status: 409 }),
) {}

export class ReintersectAppInstallRevokedError extends Schema.TaggedError<ReintersectAppInstallRevokedError>()(
  "ReintersectAppInstallRevokedError",
  { ...commonErrorFields, installId: ReintersectAppInstallIdSchema },
  HttpApiSchema.annotations({ status: 403 }),
) {}

export class ReintersectAppInstallNotFoundError extends Schema.TaggedError<ReintersectAppInstallNotFoundError>()(
  "ReintersectAppInstallNotFoundError",
  { ...commonErrorFields, installId: ReintersectAppInstallIdSchema },
  HttpApiSchema.annotations({ status: 404 }),
) {}

export class ReintersectAppScopeMissingError extends Schema.TaggedError<ReintersectAppScopeMissingError>()(
  "ReintersectAppScopeMissingError",
  { ...commonErrorFields, scope: ReintersectAppOpenScopeSchema },
  HttpApiSchema.annotations({ status: 403 }),
) {}

export class ReintersectAppNotFoundError extends Schema.TaggedError<ReintersectAppNotFoundError>()(
  "ReintersectAppNotFoundError",
  { ...commonErrorFields, appId: ReintersectAppIdSchema },
  HttpApiSchema.annotations({ status: 404 }),
) {}

export class ReintersectAppBlockNotFoundError extends Schema.TaggedError<ReintersectAppBlockNotFoundError>()(
  "ReintersectAppBlockNotFoundError",
  { ...commonErrorFields, blockId: ReintersectAppBlockIdSchema },
  HttpApiSchema.annotations({ status: 404 }),
) {}

export class ReintersectAppMemberNotFoundError extends Schema.TaggedError<ReintersectAppMemberNotFoundError>()(
  "ReintersectAppMemberNotFoundError",
  { ...commonErrorFields, memberId: ReintersectMemberIdSchema },
  HttpApiSchema.annotations({ status: 404 }),
) {}

export class ReintersectAppBlockTypeUnknownError extends Schema.TaggedError<ReintersectAppBlockTypeUnknownError>()(
  "ReintersectAppBlockTypeUnknownError",
  { ...commonErrorFields, blockType: Schema.String },
  HttpApiSchema.annotations({ status: 422 }),
) {}

export class ReintersectAppReferenceKindUnknownError extends Schema.TaggedError<ReintersectAppReferenceKindUnknownError>()(
  "ReintersectAppReferenceKindUnknownError",
  { ...commonErrorFields, kind: Schema.String },
  HttpApiSchema.annotations({ status: 422 }),
) {}

export class ReintersectAppBlockPropsInvalidError extends Schema.TaggedError<ReintersectAppBlockPropsInvalidError>()(
  "ReintersectAppBlockPropsInvalidError",
  { ...commonErrorFields, issues: Schema.Array(ReintersectApiValidationIssueSchema) },
  HttpApiSchema.annotations({ status: 422 }),
) {}

export class ReintersectAppBlockStateInvalidError extends Schema.TaggedError<ReintersectAppBlockStateInvalidError>()(
  "ReintersectAppBlockStateInvalidError",
  {
    ...commonErrorFields,
    blockId: Schema.optional(ReintersectAppBlockIdSchema),
    issues: Schema.Array(ReintersectApiValidationIssueSchema),
  },
  HttpApiSchema.annotations({ status: 422 }),
) {}

export class ReintersectAppBlockVersionConflictError extends Schema.TaggedError<ReintersectAppBlockVersionConflictError>()(
  "ReintersectAppBlockVersionConflictError",
  {
    ...commonErrorFields,
    blockId: ReintersectAppBlockIdSchema,
    expectedVersion: ReintersectAppRevisionSchema,
    currentVersion: ReintersectAppRevisionSchema,
  },
  HttpApiSchema.annotations({ status: 409 }),
) {}

export class ReintersectAppBlockFinalError extends Schema.TaggedError<ReintersectAppBlockFinalError>()(
  "ReintersectAppBlockFinalError",
  { ...commonErrorFields, blockId: ReintersectAppBlockIdSchema },
  HttpApiSchema.annotations({ status: 409 }),
) {}

export class ReintersectAppInvocationUpdateRateLimitedError extends Schema.TaggedError<ReintersectAppInvocationUpdateRateLimitedError>()(
  "ReintersectAppInvocationUpdateRateLimitedError",
  { ...commonErrorFields, retryAfterMs: Schema.Number.pipe(Schema.int(), Schema.nonNegative()) },
  HttpApiSchema.annotations({ status: 429 }),
) {}

export class ReintersectAppInvocationClosedError extends Schema.TaggedError<ReintersectAppInvocationClosedError>()(
  "ReintersectAppInvocationClosedError",
  commonErrorFields,
  HttpApiSchema.annotations({ status: 409 }),
) {}

export class ReintersectAppInvocationVisibilityMismatchError extends Schema.TaggedError<ReintersectAppInvocationVisibilityMismatchError>()(
  "ReintersectAppInvocationVisibilityMismatchError",
  commonErrorFields,
  HttpApiSchema.annotations({ status: 422 }),
) {}

export class ReintersectAppInvocationBlockMismatchError extends Schema.TaggedError<ReintersectAppInvocationBlockMismatchError>()(
  "ReintersectAppInvocationBlockMismatchError",
  commonErrorFields,
  HttpApiSchema.annotations({ status: 422 }),
) {}

export class ReintersectAppResponseInvalidError extends Schema.TaggedError<ReintersectAppResponseInvalidError>()(
  "ReintersectAppResponseInvalidError",
  commonErrorFields,
  HttpApiSchema.annotations({ status: 502 }),
) {}
