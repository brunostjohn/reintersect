import { ReintersectApiRateLimitExceededError } from "@api/errors/request";
import { ReintersectApiServiceUnavailableError } from "@api/errors/service";
import {
  ReintersectApiAuthenticationError,
  ReintersectApiAuthorizationError,
} from "@api/errors/types";
import {
  ReintersectApiAccessSchema,
  ReintersectApiKeyIdSchema,
  ReintersectMemberIdSchema,
  ReintersectUserIdSchema,
  ReintersectWorkspaceIdSchema,
} from "@api/schemas/primitives";
import { reintersectApiStrictAnnotations } from "@api/schemas/strict";
import { Schema } from "effect";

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
