import { HttpApiMiddleware } from "@effect/platform";
import { RpcMiddleware } from "@effect/rpc";
import { RedisError } from "@reintersect/effect/errors";
import { Context, Schema } from "effect";
import { BetterAuthError, DbError, UnauthorizedError, UnpaidError } from "#errors/index";
import { SessionSchema, UserSchema } from "#middleware/auth/definition";
import { MemberSchema, OrgSchema } from "#middleware/org/definition";

export class Paid extends Schema.Class<Paid>("Paid")({
  paid: Schema.Boolean,
  org: OrgSchema,
  member: MemberSchema,
  session: SessionSchema,
  user: UserSchema,
}) {}

export class CurrentPaid extends Context.Tag("@reintersect/backend/middleware/paid/CurrentPaid")<
  CurrentPaid,
  Paid
>() {}

export class PaidMiddleware extends HttpApiMiddleware.Tag<PaidMiddleware>()(
  "@reintersect/middleware/paid",
  {
    failure: Schema.Union(UnauthorizedError, BetterAuthError, UnpaidError, DbError, RedisError),
    provides: CurrentPaid,
  },
) {}

export class PaidRpcMiddleware extends RpcMiddleware.Tag<PaidRpcMiddleware>()(
  "@reintersect/middleware/paid/Rpc",
  {
    failure: Schema.Union(UnauthorizedError, BetterAuthError, UnpaidError, DbError, RedisError),
    provides: CurrentPaid,
  },
) {}
