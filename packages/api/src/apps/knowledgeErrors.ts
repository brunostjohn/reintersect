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
import { ReintersectCircleIdSchema } from "#schemas/primitives";
import {
  ReintersectAppMemberNotFoundError,
  ReintersectAppReferenceKindUnknownError,
  ReintersectAppScopeMissingError,
} from "./errors";

export class ReintersectAppReferenceKindNotSearchableError extends Schema.TaggedError<ReintersectAppReferenceKindNotSearchableError>()(
  "ReintersectAppReferenceKindNotSearchableError",
  { ...commonErrorFields, kind: Schema.String },
  HttpApiSchema.annotations({ status: 422 }),
) {}

export class ReintersectAppCircleNotFoundError extends Schema.TaggedError<ReintersectAppCircleNotFoundError>()(
  "ReintersectAppCircleNotFoundError",
  { ...commonErrorFields, circleIds: Schema.Array(ReintersectCircleIdSchema) },
  HttpApiSchema.annotations({ status: 404 }),
) {}

const base = Schema.Union(
  ReintersectApiInvalidRequestError,
  ReintersectApiInternalServerError,
  ReintersectApiServiceUnavailableError,
  ReintersectApiUnknownError,
);

export const ReintersectAppSearchObjectsUpsertError = Schema.Union(
  base,
  ReintersectAppScopeMissingError,
  ReintersectAppReferenceKindUnknownError,
  ReintersectAppReferenceKindNotSearchableError,
  ReintersectAppCircleNotFoundError,
);

export const ReintersectAppSearchObjectsRemoveError = Schema.Union(
  base,
  ReintersectAppScopeMissingError,
);

export const ReintersectAppMemoriesCreateError = Schema.Union(
  base,
  ReintersectAppScopeMissingError,
  ReintersectAppCircleNotFoundError,
  ReintersectAppMemberNotFoundError,
  ReintersectApiRateLimitExceededError,
);
