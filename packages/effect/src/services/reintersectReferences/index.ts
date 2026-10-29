import type { ActivitySession } from "@reintersect/database";
import type {
  ReintersectAgentReferenceDetails,
  ReintersectDecisionReferenceDetails,
  ReintersectMessageReferenceDetails,
  ReintersectPostReferenceDetails,
} from "#schema/externalReferences/reintersectDetails";
import type {
  ReferenceDocumentTextService,
  ReintersectAgentTarget,
  ReintersectCallTarget,
  ReintersectDecisionTarget,
  ReintersectMessageTarget,
  ReintersectPostTarget,
  ReintersectReferenceMember,
  ResolveReintersectKindOptions,
  ResolveReintersectReferenceOptions,
} from "./types";
import {
  ACTOR_IDENTITY_SELECT,
  agentConversationAccessibleBy,
  PrismaService,
  teamAccessibleBy,
} from "@reintersect/database";
import {
  conversationTurnState,
  conversationTurnStateSelect,
  postCounts,
  postCountsSelect,
} from "@reintersect/database/turnState";
import { Array, Context, Effect, Match, Option } from "effect";
import { REINTERSECT_REFERENCE_LABELS } from "#schema/connectorResources";
import { ExternalReferenceUnavailable } from "#schema/externalReferences/index";
import { actorIdentity, hasActorIdentitySource } from "#utils/actorIdentity";
import { userDisplayName } from "#utils/userDisplayName";
import { CALL_REFERENCE_SELECT, callReferenceDetails, circleCallReferenceRow } from "./call";
import { resolveCircleReference } from "./circle";
import { resolvePersonReference } from "./person";
import { bounded, nonEmpty, presentOr, restrictedDetails } from "./shared";
import { resolveStoryReference } from "./story";

export type * from "./types";

const LONG_TEXT_LIMIT = 4000;

const OWNER_LIMIT = 50;

const EMOJI_LIMIT = 64;

const MEMBER_NAME = {
  select: { id: true, user: { select: { name: true, firstName: true, lastName: true } } },
} as const;

const memberName = (member: ReintersectReferenceMember) => bounded(userDisplayName(member.user));

export class ReferenceDocumentText extends Context.Tag("@reintersect/effect/ReferenceDocumentText")<
  ReferenceDocumentText,
  ReferenceDocumentTextService
>() {}

export class ReintersectReferences extends Effect.Service<ReintersectReferences>()(
  "ReintersectReferences",
  {
    effect: Effect.gen(function* () {
      const db = yield* PrismaService;
      const documents = yield* ReferenceDocumentText;

      const withDb = Effect.provideService(PrismaService, db);

      const teamOpenTo = (teamId: string, session: ActivitySession | undefined) =>
        Option.match(Option.fromNullable(session), {
          onNone: () => Effect.succeed(true),
          onSome: (viewer) =>
            db.team
              .findFirst({
                where: { AND: [{ id: teamId }, teamAccessibleBy(viewer)] },
                select: { id: true },
              })
              .pipe(Effect.map((team) => team !== null)),
        });

      const resolveMessage = Effect.fn("ReintersectReferences.resolveMessage")(function* ({
        orgId,
        session,
        target,
      }: ResolveReintersectKindOptions<ReintersectMessageTarget>) {
        const message = yield* presentOr(
          db.teamMessageBoardPostComment.findFirst({
            where: {
              id: target.identifier,
              internal: false,
              team: { orgId },
              streamEntry: { isNot: null },
            },
            select: {
              content: true,
              createdAt: true,
              team: { select: { id: true, name: true, slug: true, emoji: true } },
              author: { select: ACTOR_IDENTITY_SELECT },
            },
          }),
          "This message is gone",
        );
        const { team } = message;

        if (team === null) return restrictedDetails(target);
        if (!(yield* teamOpenTo(team.id, session))) return restrictedDetails(target);

        const author = Option.map(
          Option.liftPredicate(message.author, hasActorIdentitySource),
          actorIdentity,
        );

        return {
          provider: "reintersect",
          kind: "message",
          access: "full",
          identifier: target.identifier,
          url: target.url,
          title:
            bounded(documents.titleText(message.content).trim()) ||
            REINTERSECT_REFERENCE_LABELS.message,
          description: null,
          circleId: team.id,
          circleName: bounded(team.name),
          circleSlug: bounded(team.slug),
          circleEmoji: team.emoji === null ? null : bounded(team.emoji, EMOJI_LIMIT),
          authorMemberId: Option.getOrNull(Option.flatMap(author, ({ memberId }) => memberId)),
          authorName: Option.getOrNull(Option.map(author, ({ name }) => bounded(name))),
          createdAt: message.createdAt.toISOString(),
        } satisfies typeof ReintersectMessageReferenceDetails.Type;
      });

      const resolvePost = Effect.fn("ReintersectReferences.resolvePost")(function* ({
        orgId,
        session,
        target,
      }: ResolveReintersectKindOptions<ReintersectPostTarget>) {
        const post = yield* presentOr(
          db.teamMessageBoardPost.findFirst({
            where: { id: target.identifier, team: { orgId } },
            select: {
              title: true,
              aiGeneratedTitle: true,
              aiGeneratedSummary: true,
              createdAt: true,
              ...postCountsSelect,
              team: { select: { id: true, name: true, slug: true, emoji: true } },
              author: { select: ACTOR_IDENTITY_SELECT },
              currentDecision: { select: { id: true, titleText: true, createdAt: true } },
            },
          }),
          "This conversation is gone",
        );

        if (!(yield* teamOpenTo(post.team.id, session))) return restrictedDetails(target);

        const author = Option.map(
          Option.liftPredicate(post.author, hasActorIdentitySource),
          actorIdentity,
        );
        const title = Option.getOrElse(
          Option.orElse(nonEmpty(documents.titleText(post.title)), () =>
            nonEmpty(post.aiGeneratedTitle),
          ),
          () => REINTERSECT_REFERENCE_LABELS.post,
        );
        const counts = postCounts(post);

        return {
          provider: "reintersect",
          kind: "post",
          access: "full",
          identifier: target.identifier,
          url: target.url,
          title,
          description: Option.getOrNull(nonEmpty(post.aiGeneratedSummary)),
          circleId: post.team.id,
          circleName: bounded(post.team.name),
          circleSlug: bounded(post.team.slug),
          circleEmoji: Option.getOrNull(
            Option.map(nonEmpty(post.team.emoji), (emoji) => bounded(emoji, EMOJI_LIMIT)),
          ),
          authorMemberId: Option.getOrNull(Option.flatMap(author, ({ memberId }) => memberId)),
          authorName: Option.getOrNull(Option.map(author, ({ name }) => bounded(name))),
          replyCount: counts.commentCount,
          createdAt: post.createdAt.toISOString(),
          lastActivityAt: counts.updatedAt.toISOString(),
          decision:
            post.currentDecision === null
              ? null
              : {
                  decisionId: post.currentDecision.id,
                  title: bounded(post.currentDecision.titleText),
                  decidedAt: post.currentDecision.createdAt.toISOString(),
                },
        } satisfies typeof ReintersectPostReferenceDetails.Type;
      });

      const resolveDecision = Effect.fn("ReintersectReferences.resolveDecision")(function* ({
        orgId,
        session,
        target,
      }: ResolveReintersectKindOptions<ReintersectDecisionTarget>) {
        const decision = yield* presentOr(
          db.teamMessageBoardPostDecision.findFirst({
            where: { id: target.identifier, post: { team: { orgId } } },
            select: {
              id: true,
              postId: true,
              titleText: true,
              summaryText: true,
              createdAt: true,
              post: { select: { teamId: true, currentDecisionId: true } },
              resolvedBy: MEMBER_NAME,
              participants: {
                where: { role: "action_owner" },
                orderBy: { rank: "asc" },
                take: OWNER_LIMIT,
                select: { member: MEMBER_NAME },
              },
            },
          }),
          "This decision is gone",
        );

        if (!(yield* teamOpenTo(decision.post.teamId, session))) return restrictedDetails(target);

        const owners = Array.map(decision.participants, ({ member }) => member);

        return {
          provider: "reintersect",
          kind: "decision",
          access: "full",
          identifier: target.identifier,
          url: target.url,
          title: Option.getOrElse(
            nonEmpty(decision.titleText),
            () => REINTERSECT_REFERENCE_LABELS.decision,
          ),
          description: null,
          postId: decision.postId,
          circleId: decision.post.teamId,
          status: decision.post.currentDecisionId === decision.id ? "current" : "superseded",
          outcome: Option.getOrNull(
            Option.map(nonEmpty(decision.summaryText), (text) => bounded(text, LONG_TEXT_LIMIT)),
          ),
          ownerMemberIds: Array.map(owners, ({ id }) => id),
          ownerNames: Array.map(owners, memberName),
          resolvedByName: decision.resolvedBy === null ? null : memberName(decision.resolvedBy),
          decidedAt: decision.createdAt.toISOString(),
        } satisfies typeof ReintersectDecisionReferenceDetails.Type;
      });

      const resolveAgent = Effect.fn("ReintersectReferences.resolveAgent")(function* ({
        orgId,
        session,
        target,
      }: ResolveReintersectKindOptions<ReintersectAgentTarget>) {
        const conversation = yield* presentOr(
          db.memberAgentConversation.findFirst({
            where: {
              id: target.identifier,
              organizationId: orgId,
              deletedAt: null,
              parentId: null,
            },
            select: {
              title: true,
              memberId: true,
              lastMessageAt: true,
              ...conversationTurnStateSelect,
              summaries: {
                where: { deletedAt: null },
                orderBy: { createdAt: "desc" },
                take: 1,
                select: { summary: true },
              },
            },
          }),
          "This agent chat is gone",
        );
        const open = yield* Option.match(Option.fromNullable(session), {
          onNone: () => Effect.succeed(true),
          onSome: (viewer) =>
            db.memberAgentConversation
              .findFirst({
                where: { AND: [{ id: target.identifier }, agentConversationAccessibleBy(viewer)] },
                select: { id: true },
              })
              .pipe(Effect.map((row) => row !== null)),
        });

        if (!open) return restrictedDetails(target);

        return {
          provider: "reintersect",
          kind: "agent",
          access: "full",
          identifier: target.identifier,
          url: target.url,
          title: Option.getOrElse(
            nonEmpty(conversation.title),
            () => REINTERSECT_REFERENCE_LABELS.agent,
          ),
          description: null,
          summary: Option.getOrNull(
            Option.map(
              Option.flatMap(Array.head(conversation.summaries), ({ summary }) =>
                nonEmpty(summary),
              ),
              (text) => bounded(text, LONG_TEXT_LIMIT),
            ),
          ),
          lastActivityAt: conversation.lastMessageAt.toISOString(),
          ownerMemberId: conversation.memberId,
          messageCount: conversationTurnState(conversation).messageCount,
        } satisfies typeof ReintersectAgentReferenceDetails.Type;
      });

      const resolveCall = Effect.fn("ReintersectReferences.resolveCall")(function* ({
        orgId,
        session,
        target,
      }: ResolveReintersectKindOptions<ReintersectCallTarget>) {
        const call = yield* presentOr(
          db.call
            .findFirst({
              where: { id: target.identifier, organizationId: orgId },
              select: CALL_REFERENCE_SELECT,
            })
            .pipe(
              Effect.map((row) =>
                Option.getOrNull(
                  Option.filter(
                    Option.flatMap(Option.fromNullable(row), circleCallReferenceRow),
                    ({ postId }) => postId === target.postId,
                  ),
                ),
              ),
            ),
          "This call is gone",
        );

        if (!(yield* teamOpenTo(call.teamId, session))) return restrictedDetails(target);

        return callReferenceDetails({ call, target, titleText: documents.titleText });
      });

      return {
        resolve: Effect.fn("ReintersectReferences.resolve")(
          function* ({ orgId, session, target }: ResolveReintersectReferenceOptions) {
            yield* Effect.annotateCurrentSpan({
              "organization.id": orgId,
              "reintersect_reference.kind": target.kind,
              "reintersect_reference.viewer": session !== undefined,
            });

            return yield* Match.value(target).pipe(
              Match.discriminatorsExhaustive("kind")({
                post: (post) => resolvePost({ orgId, session, target: post }),
                message: (message) => resolveMessage({ orgId, session, target: message }),
                decision: (decision) => resolveDecision({ orgId, session, target: decision }),
                agent: (agent) => resolveAgent({ orgId, session, target: agent }),
                call: (call) => resolveCall({ orgId, session, target: call }),
                story: (story) =>
                  resolveStoryReference({ orgId, session, target: story }).pipe(withDb),
                person: (person) =>
                  resolvePersonReference({ orgId, session, target: person }).pipe(withDb),
                circle: (circle) =>
                  resolveCircleReference({ orgId, session, target: circle }).pipe(withDb),
              }),
            );
          },
          Effect.catchTag("PrismaConnectionError", () =>
            Effect.fail(
              new ExternalReferenceUnavailable({ message: "Unable to read this reference" }),
            ),
          ),
        ),
      };
    }),
  },
) {}
