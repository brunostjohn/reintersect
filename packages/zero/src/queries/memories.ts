import { Schema } from "effect";
import { builder } from "#builder";
import { defineQuery } from "#effect/query";
import {
  currentMemory,
  hasAccessToTeam,
  isMemberFull,
  readableMemory,
  readableScopeProfile,
  type SessionCtx,
} from "#helpers/index";

const MemoryProfileArgs = Schema.Struct({
  scopeKind: Schema.Literal("member", "circle", "workspace"),
  teamId: Schema.optional(Schema.String),
});

const CIRCLE_CORE_LIMIT = 30;

const ENTITY_FACTS_LIMIT = 6;

const CALL_NOTE_TAG = "call_note";

const COUNTERPART_PROMISE_TAG = "counterpart_promise";

const circleMemories = (ctx: SessionCtx, teamId: string) =>
  currentMemory(builder.agentMemory)
    .where("organizationId", "=", ctx.orgId)
    .where("scopeKind", "=", "circle")
    .where("teamId", "=", teamId);

const circleCoreMemories = (ctx: SessionCtx, teamId: string) =>
  circleMemories(ctx, teamId)
    .where("kind", "IN", ["decision", "profile", "work_state", "commitment"])
    .whereExists("team", hasAccessToTeam(ctx, teamId), { scalar: true })
    .related("provenance", (provenance) =>
      provenance
        .related("call", (call) => call.related("post").one())
        .orderBy("createdAt", "desc")
        .one(),
    )
    .orderBy("createdAt", "desc")
    .limit(CIRCLE_CORE_LIMIT);

const circleEntityFacts = (ctx: SessionCtx, teamId: string) =>
  circleMemories(ctx, teamId)
    .where("kind", "IN", ["decision", "work_state", "knowledge"])
    .where("tag", "IS NOT", CALL_NOTE_TAG)
    .whereExists("team", hasAccessToTeam(ctx, teamId), { scalar: true })
    .orderBy("createdAt", "desc")
    .limit(ENTITY_FACTS_LIMIT);

const MEMBER_FACT_KINDS = ["profile", "work_state", "preference", "commitment"] as const;

const SHARED_SUBJECT_FACT_KINDS = ["knowledge", "decision"] as const;

const SHARED_SCOPE_KINDS = ["circle", "workspace"] as const;

const memberEntityFacts = (ctx: SessionCtx, memberId: string) => {
  const readable = readableMemory(ctx)(currentMemory(builder.agentMemory))
    .where("tag", "IS NOT", CALL_NOTE_TAG)
    .where("tag", "IS NOT", COUNTERPART_PROMISE_TAG);
  const aboutMember =
    memberId === ctx.memberId
      ? readable.where("kind", "IN", MEMBER_FACT_KINDS).where("aboutMemberId", "=", memberId)
      : readable.where(({ and, cmp, exists, or }) =>
          or(
            and(
              cmp("aboutMemberId", "=", memberId),
              or(
                cmp("kind", "IN", MEMBER_FACT_KINDS),
                and(
                  cmp("kind", "IN", SHARED_SUBJECT_FACT_KINDS),
                  cmp("scopeKind", "IN", SHARED_SCOPE_KINDS),
                ),
              ),
            ),
            and(
              cmp("kind", "IN", MEMBER_FACT_KINDS),
              exists("provenance", (provenance) =>
                provenance.where("authorMemberId", "=", memberId),
              ),
            ),
          ),
        );

  return aboutMember.orderBy("createdAt", "desc").limit(ENTITY_FACTS_LIMIT);
};

export const memoryQueries = {
  profile: defineQuery(MemoryProfileArgs, ({ args: { scopeKind, teamId }, ctx }) =>
    scopeKind === "circle"
      ? builder.agentMemoryScopeProfile
          .where("organizationId", "=", ctx.orgId)
          .where("scopeKind", "=", scopeKind)
          .where("teamId", "=", teamId ?? "")
          .whereExists("team", hasAccessToTeam(ctx, teamId ?? ""), { scalar: true })
          .one()
      : readableScopeProfile(ctx)(builder.agentMemoryScopeProfile)
          .where("scopeKind", "=", scopeKind)
          .one(),
  ),
  codingSessions: defineQuery(Schema.Struct({}), ({ ctx }) =>
    builder.agentCodingSession
      .where("organizationId", "=", ctx.orgId)
      .where("memberId", "=", ctx.memberId)
      .whereExists("member", isMemberFull(ctx), { scalar: true })
      .orderBy("lastEventAt", "desc")
      .limit(20),
  ),
  circleCore: defineQuery(Schema.Struct({ teamId: Schema.String }), ({ args: { teamId }, ctx }) =>
    circleCoreMemories(ctx, teamId),
  ),
  entityFacts: defineQuery(
    Schema.Struct({ kind: Schema.Literal("member", "circle"), id: Schema.String }),
    ({ args: { kind, id }, ctx }) =>
      kind === "circle" ? circleEntityFacts(ctx, id) : memberEntityFacts(ctx, id),
  ),
  sinceLastLook: defineQuery(
    Schema.Struct({ afterMs: Schema.Number, teamId: Schema.String }),
    ({ args: { afterMs, teamId }, ctx }) =>
      circleCoreMemories(ctx, teamId).where("createdAt", ">", afterMs),
  ),
};
