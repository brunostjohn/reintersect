import type { QueryResultType } from "@reintersect/database/zero";
import { Schema } from "effect";
import { builder } from "#builder";
import { defineQuery } from "#effect/query";
import { isActive, isMember } from "#helpers/index";

export const memberProfileQueries = {
  byMember: defineQuery(Schema.Struct({ memberId: Schema.String }), ({ args: { memberId }, ctx }) =>
    builder.memberProfile
      .where("memberId", "=", memberId)
      .whereExists(
        "member",
        (member) =>
          isActive(
            member.where("id", "=", memberId).where("organizationId", "=", ctx.orgId),
          ).whereExists(
            "organization",
            (organization) =>
              organization
                .where("id", "=", ctx.orgId)
                .whereExists("members", isMember(ctx), { scalar: true }),
            { scalar: true },
          ),
        { scalar: true },
      )
      .one(),
  ),
};

export type MemberProfileResult = QueryResultType<typeof memberProfileQueries.byMember>;
