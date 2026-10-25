import type { LiveSchema, Query, QueryResultType } from "@reintersect/database/zero";
import type { SessionCtx } from "#helpers/index";
import { Schema } from "effect";
import { builder } from "#builder";
import { defineQuery } from "#effect/query";
import { hasAccess, hasAccessToTeam, isMember, visibleDirectMessage } from "#helpers/index";
import { readableVoiceMemo } from "#helpers/voiceMemo";
import { sortedCallPair, visibleCall } from "#queries/calls";

export const CIRCLE_EXTERNALS_MAX = 100;

export const PERSON_MERGE_SUGGESTIONS_MAX = 10;

export const PERSON_PROMISES_MAX = 50;

export const MEMBER_PERSONS_MAX = 500;

export const PERSON_MET_IN_MAX = 50;

export const workspacePerson =
  (ctx: SessionCtx) =>
  <TReturn, TPinned extends string = never>(q: Query<"person", LiveSchema, TReturn, TPinned>) =>
    q
      .where("organizationId", "=", ctx.orgId)
      .whereExists(
        "organization",
        (organization) =>
          organization
            .where("id", "=", ctx.orgId)
            .whereExists("members", isMember(ctx), { scalar: true }),
        { scalar: true },
      );

export const readablePersonPromise =
  (ctx: SessionCtx) =>
  <TReturn, TPinned extends string = never>(
    q: Query<"personPromise", LiveSchema, TReturn, TPinned>,
  ) =>
    q
      .where("organizationId", "=", ctx.orgId)
      .where(({ cmp, exists, or }) =>
        or(
          cmp("owedToMemberId", "=", ctx.memberId),
          exists("team", hasAccess(ctx)),
          exists("call", visibleCall(ctx)),
          exists("voiceMemo", readableVoiceMemo(ctx)),
        ),
      );

const metInCalls =
  (ctx: SessionCtx) =>
  <TReturn, TPinned extends string = never>(
    q: Query<"callParticipant", LiveSchema, TReturn, TPinned>,
  ) =>
    q
      .whereExists("call", (call) => visibleCall(ctx)(call.where("status", "=", "ended")))
      .orderBy("createdAt", "desc")
      .limit(PERSON_MET_IN_MAX)
      .related("call", (call) => call.related("team").related("post"));

const metInMemos =
  (ctx: SessionCtx) =>
  <TReturn, TPinned extends string = never>(
    q: Query<"voiceMemoSpeaker", LiveSchema, TReturn, TPinned>,
  ) =>
    q
      .whereExists("memo", readableVoiceMemo(ctx))
      .orderBy("createdAt", "desc")
      .limit(PERSON_MET_IN_MAX)
      .related("memo", (memo) =>
        memo.related("team").related("memberChatMessage", visibleDirectMessage(ctx)),
      );

export const personIdentityQueries = {
  personById: defineQuery(
    Schema.Struct({ personId: Schema.String }),
    ({ args: { personId }, ctx }) =>
      workspacePerson(ctx)(builder.person.where("id", "=", personId))
        .related("member", (member) => member.related("user"))
        .related("mergedInto")
        .one(),
  ),
  personMetIn: defineQuery(
    Schema.Struct({ personId: Schema.String }),
    ({ args: { personId }, ctx }) =>
      workspacePerson(ctx)(builder.person.where("id", "=", personId))
        .related("callParticipants", metInCalls(ctx))
        .related("memoSpeakers", metInMemos(ctx))
        .one(),
  ),
  memberPersons: defineQuery(
    Schema.Struct({
      memberIds: Schema.Array(Schema.String).pipe(Schema.maxItems(MEMBER_PERSONS_MAX)),
    }),
    ({ args: { memberIds }, ctx }) =>
      workspacePerson(ctx)(builder.person)
        .where("kind", "=", "member")
        .where("memberId", "IN", [...memberIds])
        .where("mergedIntoId", "IS", null)
        .orderBy("normalizedName", "asc")
        .limit(MEMBER_PERSONS_MAX)
        .related("member", (member) => member.related("user")),
  ),
  circleExternals: defineQuery(
    Schema.Struct({ teamId: Schema.String }),
    ({ args: { teamId }, ctx }) =>
      workspacePerson(ctx)(builder.person)
        .where("kind", "=", "external")
        .where("mergedIntoId", "IS", null)
        .where(({ exists, or }) =>
          or(
            exists("callParticipants", (participant) =>
              participant.whereExists("call", (call) =>
                call
                  .where("teamId", "=", teamId)
                  .whereExists("team", hasAccessToTeam(ctx, teamId), { scalar: true }),
              ),
            ),
            exists("memoSpeakers", (speaker) =>
              speaker.whereExists("memo", (memo) =>
                memo
                  .where("teamId", "=", teamId)
                  .whereExists("team", hasAccessToTeam(ctx, teamId), { scalar: true }),
              ),
            ),
          ),
        )
        .orderBy("normalizedName", "asc")
        .limit(CIRCLE_EXTERNALS_MAX),
  ),
  mergeSuggestions: defineQuery(
    Schema.Struct({ personId: Schema.String }),
    ({ args: { personId }, ctx }) =>
      builder.personMergeSuggestion
        .where("organizationId", "=", ctx.orgId)
        .where("dismissedAt", "IS", null)
        .where(({ cmp, or }) =>
          or(cmp("personAId", "=", personId), cmp("personBId", "=", personId)),
        )
        .whereExists("personA", workspacePerson(ctx))
        .orderBy("score", "desc")
        .limit(PERSON_MERGE_SUGGESTIONS_MAX)
        .related("personA", (person) => person.where("mergedIntoId", "IS", null))
        .related("personB", (person) => person.where("mergedIntoId", "IS", null)),
  ),
  promises: defineQuery(Schema.Struct({ personId: Schema.String }), ({ args: { personId }, ctx }) =>
    readablePersonPromise(ctx)(
      builder.personPromise.where("personId", "=", personId).where("status", "=", "open"),
    )
      .orderBy("createdAt", "desc")
      .limit(PERSON_PROMISES_MAX)
      .related("owedTo", (member) => member.related("user")),
  ),
  pairExternalPromises: defineQuery(
    Schema.Struct({ partnerId: Schema.String }),
    ({ args: { partnerId }, ctx }) => {
      const pair = sortedCallPair(ctx.memberId, partnerId);

      return readablePersonPromise(ctx)(
        builder.personPromise
          .where("status", "=", "open")
          .where("owedToMemberId", "IN", [ctx.memberId, partnerId])
          .where(({ exists, or }) =>
            or(
              exists("call", (call) =>
                call
                  .where("dmMemberAId", "=", pair.dmMemberAId)
                  .where("dmMemberBId", "=", pair.dmMemberBId),
              ),
              exists("voiceMemo", (memo) =>
                memo.whereExists("memberChatMessage", (message) =>
                  visibleDirectMessage(ctx)(message).where(({ and, cmp, or: either }) =>
                    either(
                      and(
                        cmp("fromMemberId", "=", ctx.memberId),
                        cmp("toMemberId", "=", partnerId),
                      ),
                      and(
                        cmp("fromMemberId", "=", partnerId),
                        cmp("toMemberId", "=", ctx.memberId),
                      ),
                    ),
                  ),
                ),
              ),
            ),
          ),
      )
        .orderBy("dueAt", "asc")
        .orderBy("createdAt", "asc")
        .limit(PERSON_PROMISES_MAX)
        .related("person")
        .related("owedTo", (member) => member.related("user"));
    },
  ),
};

export type PersonByIdResult = QueryResultType<typeof personIdentityQueries.personById>;
export type PersonMetInResult = QueryResultType<typeof personIdentityQueries.personMetIn>;
export type MemberPersonsResult = QueryResultType<typeof personIdentityQueries.memberPersons>;
export type CircleExternalsResult = QueryResultType<typeof personIdentityQueries.circleExternals>;
export type PersonMergeSuggestionsResult = QueryResultType<
  typeof personIdentityQueries.mergeSuggestions
>;
export type PersonPromisesResult = QueryResultType<typeof personIdentityQueries.promises>;
export type PairExternalPromisesResult = QueryResultType<
  typeof personIdentityQueries.pairExternalPromises
>;
