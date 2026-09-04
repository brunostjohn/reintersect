import { HttpApiMiddleware } from "@effect/platform";
import { RpcMiddleware } from "@effect/rpc";
import { RedisError } from "@reintersect/effect/errors";
import { AnalyticsProductSchema } from "@reintersect/effect/product";
import { Context, Schema } from "effect";
import { BetterAuthError, DbError, UnauthorizedError } from "#errors/index";
import { SessionSchema, UserSchema } from "#middleware/auth/definition";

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
  createdAt: Schema.Union(Schema.Date, Schema.DateFromSelf).annotations({
    jsonSchema: {
      type: "string",
    },
  }),
});

export class OrgAndMember extends Schema.Class<OrgAndMember>("OrgAndMember")({
  product: Schema.optional(AnalyticsProductSchema),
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
    failure: Schema.Union(UnauthorizedError, BetterAuthError, DbError, RedisError),
    provides: CurrentOrgAndMember,
  },
) {}

export class OrgRpcMiddleware extends RpcMiddleware.Tag<OrgRpcMiddleware>()(
  "@reintersect/middleware/org/Rpc",
  {
    failure: Schema.Union(UnauthorizedError, BetterAuthError, DbError, RedisError),
    provides: CurrentOrgAndMember,
  },
) {}
