import type { ApiKeyAccess } from "@reintersect/effect/schema";
import { ApiKeyAccessSchema } from "@reintersect/effect/schema";
import { Context, Effect, Schema } from "effect";
import { MemberSchema, OrgSchema, UserSchema } from "#client";
import { UnauthorizedError } from "#errors/index";

export const assertApiKeyAccess = Effect.fn("apiKey.assertAccess")(
  (access: ApiKeyAccess, required: ApiKeyAccess) =>
    Effect.if(required === "read" || access === "readWrite", {
      onFalse: () =>
        Effect.fail(
          new UnauthorizedError({
            message: "You are not authorized to access this resource",
          }),
        ),
      onTrue: () => Effect.void,
    }),
);

export class ApiKey extends Schema.Class<ApiKey>("ApiKey")({
  org: OrgSchema,
  member: MemberSchema,
  user: UserSchema,
  paid: Schema.Boolean,
  access: ApiKeyAccessSchema,
}) {}

export class CurrentApiKey extends Context.Tag(
  "@reintersect/backend/middleware/apiKey/CurrentApiKey",
)<CurrentApiKey, ApiKey>() {}
