import { HttpApiMiddleware } from "@effect/platform";
import { RpcMiddleware } from "@effect/rpc";
import { Context, Schema } from "effect";
import { BetterAuthError, UnauthorizedError } from "#errors/index";

export const SessionSchema = Schema.Struct({
  userId: Schema.String,
  activeOrganizationId: Schema.optional(Schema.Union(Schema.String, Schema.Null)),
});

export const UserSchema = Schema.Struct({
  id: Schema.String,
  email: Schema.String,
  firstName: Schema.optional(Schema.Union(Schema.String, Schema.Null)),
  lastName: Schema.optional(Schema.Union(Schema.String, Schema.Null)),
  image: Schema.optional(Schema.Union(Schema.String, Schema.Null)),
});

export class SessionAndUser extends Schema.Class<SessionAndUser>("SessionAndUser")({
  session: SessionSchema,
  user: UserSchema,
}) {}

export class CurrentSessionAndUser extends Context.Tag(
  "@reintersect/backend/middleware/auth/CurrentSessionAndUser",
)<CurrentSessionAndUser, SessionAndUser>() {}

export class AuthMiddleware extends HttpApiMiddleware.Tag<AuthMiddleware>()(
  "@reintersect/middleware/auth",
  {
    failure: Schema.Union(UnauthorizedError, BetterAuthError),
    provides: CurrentSessionAndUser,
  },
) {}

export class AuthRpcMiddleware extends RpcMiddleware.Tag<AuthRpcMiddleware>()(
  "@reintersect/middleware/auth/Rpc",
  {
    failure: Schema.Union(UnauthorizedError, BetterAuthError),
    provides: CurrentSessionAndUser,
  },
) {}
