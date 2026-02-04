import { Schema, Context } from "effect";
import { HttpApiMiddleware } from "@effect/platform";
import { BetterAuthError, UnauthorizedError } from "@/errors";
import { RpcMiddleware } from "@effect/rpc";
import { SessionSchema } from "../auth/definition";
import { UserSchema } from "../auth/definition";

export const OrgSchema = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
});

export const MemberSchema = Schema.Struct({
  id: Schema.String,
  role: Schema.String,
  userId: Schema.String,
  organizationId: Schema.String,
  subtitle: Schema.optional(Schema.Union(Schema.String, Schema.Null)),
  createdAt: Schema.DateFromSelf,
});

export class OrgAndMember extends Schema.Class<OrgAndMember>("OrgAndMember")({
  org: OrgSchema,
  member: MemberSchema,
  session: SessionSchema,
  user: UserSchema,
}) {}

export class CurrentOrgAndMember extends Context.Tag(
  "@reintersect/backend/middleware/org/CurrentOrgAndMember",
)<CurrentOrgAndMember, OrgAndMember>() {}

export class OrgMiddleware extends HttpApiMiddleware.Tag<OrgMiddleware>()(
  "@reintersect/middleware/org",
  {
    failure: Schema.Union(UnauthorizedError, BetterAuthError),
    provides: CurrentOrgAndMember,
  },
) {}

export class OrgRpcMiddleware extends RpcMiddleware.Tag<OrgRpcMiddleware>()(
  "@reintersect/middleware/org/Rpc",
  {
    failure: Schema.Union(UnauthorizedError, BetterAuthError),
    provides: CurrentOrgAndMember,
  },
) {}
