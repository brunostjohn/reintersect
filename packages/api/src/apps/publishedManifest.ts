import { HttpApiSchema } from "@effect/platform";
import { Schema } from "effect";
import { commonErrorFields } from "#errors/common";
import { ReintersectApiInvalidRequestError } from "#errors/request";
import {
  ReintersectApiInternalServerError,
  ReintersectApiServiceUnavailableError,
  ReintersectApiUnknownError,
} from "#errors/service";
import { ReintersectDateSchema } from "#schemas/primitives";
import { reintersectApiStrictAnnotations } from "#schemas/strict";
import { ReintersectAppReleaseTargetSchema } from "./deploy";
import { ReintersectAppNotFoundError } from "./errors";
import { ReintersectAppManifestSchema } from "./manifest";
import {
  ReintersectAppIdSchema,
  ReintersectAppVersionIdSchema,
  ReintersectAppVersionNumberSchema,
} from "./primitives";

export const ReintersectAppManifestUrlParamsSchema = Schema.Struct({
  target: ReintersectAppReleaseTargetSchema,
}).annotations(reintersectApiStrictAnnotations);

export const ReintersectAppPublishedManifestSchema = Schema.Struct({
  version: Schema.Struct({
    id: ReintersectAppVersionIdSchema,
    number: ReintersectAppVersionNumberSchema,
    createdAt: ReintersectDateSchema,
  }),
  manifest: ReintersectAppManifestSchema,
});

export class ReintersectAppVersionNotFoundError extends Schema.TaggedError<ReintersectAppVersionNotFoundError>()(
  "ReintersectAppVersionNotFoundError",
  {
    ...commonErrorFields,
    appId: ReintersectAppIdSchema,
    target: ReintersectAppReleaseTargetSchema,
  },
  HttpApiSchema.annotations({ status: 404 }),
) {}

export const ReintersectAppManifestsGetError = Schema.Union(
  ReintersectApiInvalidRequestError,
  ReintersectApiInternalServerError,
  ReintersectApiServiceUnavailableError,
  ReintersectApiUnknownError,
  ReintersectAppNotFoundError,
  ReintersectAppVersionNotFoundError,
);
