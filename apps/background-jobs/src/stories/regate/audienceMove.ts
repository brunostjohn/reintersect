import type { SettleOutgrownOptions } from "./types.ts";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import {
  ParsedStoryGate,
  parseStoryGate,
  StoryAudience,
  type StoryGate,
  storyAudienceKind,
} from "@reintersect/effect/schema";
import { AnalyticsService } from "@reintersect/effect/services";
import { Array, Cause, Effect, Option } from "effect";
import { stopStoryPublicLinks } from "#publicLinks/storyStop";
import { StoryScheduling } from "#stories/scheduling";
import { requestStorySearchSyncQuietly } from "#stories/searchSync";
import { publishStoryAudienceMoved } from "./accessChange.ts";
import { StoryAudienceVerdict } from "./types.ts";

type MoveVerdict = Extract<StoryAudienceVerdict, { readonly _tag: "Move" }>;

interface MoveStoryOptions {
  readonly organizationId: string;
  readonly verdict: MoveVerdict;
}

interface RewriteStoryOptions {
  readonly organizationId: string;
  readonly storyId: string;
}

const NO_AUDIENCE_IDS = {
  audienceTeamId: null,
  audiencePairAId: null,
  audiencePairBId: null,
  audienceAgentConversationId: null,
  audienceMemberId: null,
};

const audienceColumnsOf = (gate: StoryGate) => ({
  ...NO_AUDIENCE_IDS,
  ...ParsedStoryGate.$match(parseStoryGate(gate), {
    Circle: ({ teamId }) => ({ audienceKind: "circle" as const, audienceTeamId: teamId }),
    Pair: ({ memberAId, memberBId }) => ({
      audienceKind: "pair" as const,
      audiencePairAId: memberAId,
      audiencePairBId: memberBId,
    }),
    AgentChat: ({ agentConversationId }) => ({
      audienceKind: "agentChat" as const,
      audienceAgentConversationId: agentConversationId,
    }),
    Member: ({ memberId }) => ({ audienceKind: "member" as const, audienceMemberId: memberId }),
  }),
});

const circleOf = (gate: StoryGate) => {
  const parsed = parseStoryGate(gate);

  return ParsedStoryGate.$is("Circle")(parsed) ? parsed.teamId : undefined;
};

const captureAudienceNarrowed = Effect.fn("stories.regate.captureAudienceNarrowed")(
  function* ({ organizationId, verdict: { storyId, from, gate } }: MoveStoryOptions) {
    const analytics = yield* AnalyticsService;

    yield* analytics
      .forAgent({ orgId: organizationId, circleId: circleOf(gate) })
      .capture("story_audience_narrowed", {
        story_id: storyId,
        from_audience_kind: storyAudienceKind(from),
        to_audience_kind: storyAudienceKind(StoryAudience.Gated({ gate })),
        $insert_id: `story_audience_narrowed:${storyId}:${gate}`,
      });
  },
  Effect.catchAllCause((cause) =>
    Effect.logWarning("Couldn't record a story audience move", { cause: Cause.pretty(cause) }),
  ),
);

const followUpSkipped =
  (storyId: string, followUp: string) =>
  ({ _tag }: { readonly _tag: string }) =>
    Effect.logWarning("Couldn't schedule story work after its audience changed", {
      storyId,
      followUp,
      error: _tag,
    });

const moveStory = Effect.fn("stories.regate.moveStory")(function* (options: MoveStoryOptions) {
  const db = yield* PrismaService;
  const scheduling = yield* StoryScheduling;

  const { organizationId, verdict } = options;
  const { storyId, held, gate } = verdict;
  const regateSkipped = followUpSkipped(storyId, "regate");
  const writeSkipped = followUpSkipped(storyId, "write");

  yield* stopStoryPublicLinks({ organizationId, storyId, reason: "audience_moved" });

  const moved = yield* db.story.updateMany({
    where: { id: storyId, organizationId, ...held },
    data: audienceColumnsOf(gate),
  });

  if (moved.count === 0) return false;

  yield* publishStoryAudienceMoved(storyId);
  yield* requestStorySearchSyncQuietly([storyId]);
  yield* captureAudienceNarrowed(options);
  yield* scheduling
    .requestRegate({ organizationId, scope: { _tag: "story", storyId } })
    .pipe(Effect.catchTags({ AddJobError: regateSkipped, GetQueueError: regateSkipped }));
  yield* scheduling.markStoryDirty({ storyId, urgency: "urgent" }).pipe(
    Effect.catchTags({
      RedisError: writeSkipped,
      AddJobError: writeSkipped,
      GetQueueError: writeSkipped,
    }),
  );

  return true;
});

const rewriteStory = Effect.fn("stories.regate.rewriteOutgrown")(function* ({
  organizationId,
  storyId,
}: RewriteStoryOptions) {
  const db = yield* PrismaService;
  const scheduling = yield* StoryScheduling;

  const writeSkipped = followUpSkipped(storyId, "write");

  yield* db.story.updateMany({
    where: { id: storyId, organizationId, whereStands: { not: null } },
    data: { whereStands: null, whereStandsSources: Prisma.DbNull },
  });
  yield* scheduling
    .requestStoryWrite({ storyId, reason: "correction", refreshCause: "audienceOutgrown" })
    .pipe(Effect.catchTags({ AddJobError: writeSkipped, GetQueueError: writeSkipped }));
});

export const settleOutgrownStories = Effect.fn("stories.regate.settleOutgrown")(function* ({
  organizationId,
  verdicts,
}: SettleOutgrownOptions) {
  const moves = Array.filter(verdicts, StoryAudienceVerdict.$is("Move"));
  const rewrites = Array.filterMap(verdicts, (verdict) =>
    StoryAudienceVerdict.$is("Rewrite")(verdict) && verdict.whereStandsSet
      ? Option.some(verdict.storyId)
      : Option.none(),
  );

  const moved = yield* Effect.filter(moves, (verdict) => moveStory({ organizationId, verdict }));

  yield* Effect.forEach(rewrites, (storyId) => rewriteStory({ organizationId, storyId }), {
    discard: true,
  });

  yield* Effect.annotateCurrentSpan({
    "stories.regate.audience_moved": moved.length,
    "stories.regate.audience_rewrites": rewrites.length,
  });

  return {
    moved: Array.map(moved, ({ storyId }) => storyId),
    rewritten: rewrites,
  };
});
