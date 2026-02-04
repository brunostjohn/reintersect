import { Schema, Context } from "effect";
import { HttpApiMiddleware } from "@effect/platform";
import { BetterAuthError, UnauthorizedError } from "@/errors";
import { RpcMiddleware } from "@effect/rpc";

export const SessionSchema = Schema.Struct({
  userId: Schema.String,
  activeOrganizationId: Schema.optional(Schema.String),
});

export const UserSchema = Schema.Struct({
  id: Schema.String,
  email: Schema.String,
  firstName: Schema.optional(Schema.String),
  lastName: Schema.optional(Schema.String),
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
