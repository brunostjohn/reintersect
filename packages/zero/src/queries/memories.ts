import { Schema } from "effect";
import { builder } from "#builder";
import { defineQuery } from "#effect/query";
import { hasAccessToTeam, isMemberFull, readableScopeProfile } from "#helpers/index";

const MemoryProfileArgs = Schema.Struct({
  scopeKind: Schema.Literal("member", "circle", "workspace"),
  teamId: Schema.optional(Schema.String),
});

export const memoryQueries = {
  profile: defineQuery(MemoryProfileArgs, ({ args: { scopeKind, teamId }, ctx }) => {
    const scoped = readableScopeProfile(ctx)(builder.agentMemoryScopeProfile).where(
      "scopeKind",
      "=",
      scopeKind,
    );

    return scopeKind === "circle"
      ? scoped
          .where("teamId", "=", teamId ?? "")
          .whereExists("team", hasAccessToTeam(ctx, teamId ?? ""), { scalar: true })
          .one()
      : scoped.one();
  }),
  codingSessions: defineQuery(Schema.Struct({}), ({ ctx }) =>
    builder.agentCodingSession
      .where("organizationId", "=", ctx.orgId)
      .where("memberId", "=", ctx.memberId)
      .whereExists("member", isMemberFull(ctx), { scalar: true })
      .orderBy("lastEventAt", "desc")
      .limit(20),
  ),
};
