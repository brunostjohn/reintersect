import { Schema, Context } from "effect";
import { HttpApiMiddleware } from "@effect/platform";
import { BetterAuthError, UnauthorizedError, UnpaidError } from "@/errors";
import { RpcMiddleware } from "@effect/rpc";
import { OrgSchema } from "../org/definition";
import { MemberSchema } from "../org/definition";
import { SessionSchema } from "../auth/definition";
import { UserSchema } from "../auth/definition";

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
    failure: Schema.Union(UnauthorizedError, BetterAuthError, UnpaidError),
    provides: CurrentPaid,
  },
) {}

export class PaidRpcMiddleware extends RpcMiddleware.Tag<PaidRpcMiddleware>()(
  "@reintersect/middleware/paid/Rpc",
  {
    failure: Schema.Union(UnauthorizedError, BetterAuthError, UnpaidError),
    provides: CurrentPaid,
  },
) {}
