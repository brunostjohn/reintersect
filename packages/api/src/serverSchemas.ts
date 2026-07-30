import { Schema } from "effect";
import { ReintersectApiRateLimitExceededError } from "#errors/request";
import { ReintersectApiServiceUnavailableError } from "#errors/service";
import { ReintersectApiAuthenticationError, ReintersectApiAuthorizationError } from "#errors/types";
import {
  ReintersectApiAccessSchema,
  ReintersectApiKeyIdSchema,
  ReintersectMemberIdSchema,
  ReintersectUserIdSchema,
  ReintersectWorkspaceIdSchema,
} from "#schemas/primitives";
import { reintersectApiStrictAnnotations } from "#schemas/strict";

export const ReintersectApiPrincipalSchema = Schema.Struct({
  apiKeyId: ReintersectApiKeyIdSchema,
  userId: ReintersectUserIdSchema,
  memberId: ReintersectMemberIdSchema,
  workspaceId: ReintersectWorkspaceIdSchema,
  access: ReintersectApiAccessSchema,
}).annotations(reintersectApiStrictAnnotations);

export const ReintersectApiMiddlewareErrorSchema = Schema.Union(
  ReintersectApiAuthenticationError,
  ReintersectApiAuthorizationError,
  ReintersectApiRateLimitExceededError,
  ReintersectApiServiceUnavailableError,
);
