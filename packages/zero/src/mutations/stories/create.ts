import type { SessionCtx } from "#helpers/types";
import { TransactionService } from "@reintersect/effect/clientServices";
import { STORY_PHASE_RANK } from "@reintersect/effect/schema";
import { Effect, Match, Option, Predicate } from "effect";
import { builder } from "#builder";
import { defineEffectMutator } from "#effect/client";
import { NotAllowedException } from "#effect/errors";
import {
  accessibleNarrowedAgentConversation,
  activeWorkspace,
  hasActiveTeamMemberBySession,
} from "#helpers/index";
import { manualStoryEmoji } from "#mutations/stories/manualEmoji";
import { emptyStoryPeople } from "#mutations/stories/rowDefaults";
import { type StoryAudienceArg, StoryCreateArgsSchema } from "#mutations/stories/schemas";
import { insertPersonSource } from "#mutations/stories/sources";
import { resolveSourceTarget } from "#mutations/stories/sourceTargets";

export const STORY_AUDIENCE_REFUSED_MESSAGE = "You can't start a story for that audience.";

interface AudienceOptions {
  readonly ctx: SessionCtx;
  readonly audience: StoryAudienceArg;
}

const canReadAudience = Effect.fn("stories.canReadAudience.client")(function* ({
  ctx,
  audience,
}: AudienceOptions) {
  const tx = yield* TransactionService;

  const workspace = yield* tx.run(activeWorkspace(ctx)(builder.organization).one());

  if (workspace === undefined) return false;

  return yield* Match.value(audience).pipe(
    Match.tag("workspace", () => Effect.succeed(true)),
    Match.tag("circle", ({ teamId }) =>
      tx
        .run(
          hasActiveTeamMemberBySession(ctx)(
            builder.team.where("id", "=", teamId).where("orgId", "=", ctx.orgId),
          ).one(),
        )
        .pipe(Effect.map(Predicate.isNotUndefined)),
    ),
    Match.tag("pair", ({ memberId }) =>
      tx
        .run(
          builder.member
            .where("id", "=", memberId)
            .where("id", "!=", ctx.memberId)
            .where("organizationId", "=", ctx.orgId)
            .where("deactivated", "=", false)
            .one(),
        )
        .pipe(Effect.map(Predicate.isNotUndefined)),
    ),
    Match.tag("agentChat", ({ agentConversationId }) =>
      tx
        .run(
          accessibleNarrowedAgentConversation(ctx)(
            builder.memberAgentConversation.where("id", "=", agentConversationId),
          )
            .where("organizationId", "=", ctx.orgId)
            .one(),
        )
        .pipe(Effect.map(Predicate.isNotUndefined)),
    ),
    Match.exhaustive,
  );
});

const audienceColumns = ({ ctx, audience }: AudienceOptions) =>
  Match.value(audience).pipe(
    Match.tag("workspace", () => ({ audienceKind: "workspace" as const })),
    Match.tag("circle", ({ teamId }) => ({
      audienceKind: "circle" as const,
      audienceTeamId: teamId,
    })),
    Match.tag("pair", ({ memberId }) => ({
      audienceKind: "pair" as const,
      audiencePairAId: ctx.memberId < memberId ? ctx.memberId : memberId,
      audiencePairBId: ctx.memberId < memberId ? memberId : ctx.memberId,
    })),
    Match.tag("agentChat", ({ agentConversationId }) => ({
      audienceKind: "agentChat" as const,
      audienceAgentConversationId: agentConversationId,
    })),
    Match.exhaustive,
  );

export const storyCreateClientMutators = {
  create: defineEffectMutator(
    StoryCreateArgsSchema,
    Effect.fn("stories.create.client")(function* ({
      args: { storyId, createdAt, audience, from },
      ctx,
    }) {
      const tx = yield* TransactionService;

      const readable = yield* canReadAudience({ ctx, audience });

      if (!readable)
        return yield* new NotAllowedException({ message: STORY_AUDIENCE_REFUSED_MESSAGE });

      const source = yield* Effect.transposeMapOption(
        Option.fromNullable(from),
        ({ id, kind, targetId }) =>
          resolveSourceTarget({ ctx, kind, targetId }).pipe(
            Effect.map((target) => ({ id, kind, target })),
          ),
      );

      yield* tx.mutate.story.insert({
        id: storyId,
        organizationId: ctx.orgId,
        ...audienceColumns({ ctx, audience }),
        emoji: manualStoryEmoji(storyId),
        title: "",
        titleSource: "machine",
        phase: "discussing",
        phaseRank: STORY_PHASE_RANK.discussing,
        phaseSource: "machine",
        phaseChangedAt: createdAt,
        ...emptyStoryPeople(),
        startedAt: createdAt,
        lastActivityAt: createdAt,
        createdByKind: "person",
        createdByMemberId: ctx.memberId,
        createdAt,
        updatedAt: createdAt,
      });
      yield* tx.mutate.storyState.insert({ storyId, docRevision: 0, updatedAt: createdAt });
      yield* Effect.transposeMapOption(source, ({ id, kind, target }) =>
        insertPersonSource({ ctx, id, storyId, kind, target, at: createdAt }),
      );
    }),
  ),
};
