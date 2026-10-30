import type { CascadeUnit, WindowUrgency } from "#stories/assign/types";
import { PrismaService } from "@reintersect/database";
import {
  ParsedStoryGate,
  parseStoryGate,
  STORY_PHASE_RANK,
  type StoryGate,
  storyAudienceKind,
} from "@reintersect/effect/schema";
import { AnalyticsService } from "@reintersect/effect/services";
import { Array, Cause, Clock, Effect, Option, Order } from "effect";
import { writeCascade } from "#stories/assign/apply";
import { isImportedOnly, unitProvenance } from "#stories/provenance";
import { requestRegateQuietly } from "#stories/regate/requests";
import { roomAudience, roomCircleId } from "./room.ts";

export interface CreateDetectedStoryOptions {
  readonly organizationId: string;
  readonly room: Option.Option<StoryGate>;
  readonly title: string;
  readonly emoji: string | null;
  readonly units: Array.NonEmptyReadonlyArray<CascadeUnit>;
  readonly confidence: number;
}

interface CaptureStoryCreatedOptions {
  readonly organizationId: string;
  readonly room: Option.Option<StoryGate>;
  readonly storyId: string;
  readonly units: ReadonlyArray<CascadeUnit>;
  readonly sourceCount: number;
}

const audienceColumns = (room: Option.Option<StoryGate>) =>
  Option.match(room, {
    onNone: () => ({ audienceKind: "workspace" as const }),
    onSome: (gate) =>
      ParsedStoryGate.$match(parseStoryGate(gate), {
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

const captureStoryCreated = Effect.fn("stories.themes.storyCreated")(
  function* ({ organizationId, room, storyId, units, sourceCount }: CaptureStoryCreatedOptions) {
    const analytics = yield* AnalyticsService;

    yield* analytics
      .forAgent({ orgId: organizationId, circleId: Option.getOrUndefined(roomCircleId(room)) })
      .capture("story_created", {
        story_id: storyId,
        audience_kind: storyAudienceKind(roomAudience(room)),
        created_by: "machine",
        source_count: sourceCount,
        unit_kinds: Array.dedupe(Array.map(units, ({ kind }) => kind)),
        $insert_id: `story_created:${storyId}`,
      });
  },
  Effect.catchAllCause((cause) =>
    Effect.logWarning("Couldn't record a detected story", { cause: Cause.pretty(cause) }),
  ),
);

const removeUnplacedStory = (storyId: string) =>
  Effect.flatMap(PrismaService, (db) => db.story.deleteMany({ where: { id: storyId } })).pipe(
    Effect.asVoid,
    Effect.catchAllCause((cause) =>
      Effect.logError("Couldn't remove a detected story whose sources didn't land", {
        storyId,
        cause: Cause.pretty(cause),
      }),
    ),
  );

export const createDetectedStory = Effect.fn("stories.themes.createStory")(function* ({
  organizationId,
  room,
  title,
  emoji,
  units,
  confidence,
}: CreateDetectedStoryOptions) {
  const db = yield* PrismaService;

  const now = new Date(yield* Clock.currentTimeMillis);
  const startedAt = Array.min(
    Array.map(units, (unit) => unit.startedAt),
    Order.Date,
  );
  const lastActivityAt = Array.max(
    Array.map(units, (unit) => unit.lastActivityAt),
    Order.Date,
  );

  const { id: storyId } = yield* db.story.create({
    data: {
      organizationId,
      ...audienceColumns(room),
      title,
      emoji,
      titleSource: "machine",
      phase: "discussing",
      phaseRank: STORY_PHASE_RANK.discussing,
      phaseSource: "machine",
      phaseChangedAt: lastActivityAt,
      startedAt,
      lastActivityAt,
      createdByKind: "agent",
      createdAt: now,
      state: { create: {} },
    },
    select: { id: true },
  });
  const applied = yield* writeCascade({
    organizationId,
    assignments: Array.map(units, (unit) => ({
      unit,
      storyId,
      rule: "cluster" as const,
      score: confidence,
    })),
    refreshed: [],
    gone: [],
  }).pipe(Effect.onError(() => removeUnplacedStory(storyId)));

  yield* Effect.forEach(applied.regates, requestRegateQuietly, { discard: true });

  const sourceCount = applied.inserted + applied.revived + applied.decisions.inserted;

  yield* Effect.annotateCurrentSpan({
    "stories.story.id": storyId,
    "stories.story.sources": sourceCount,
  });
  yield* captureStoryCreated({ organizationId, room, storyId, units, sourceCount });

  const imported = yield* isImportedOnly(unitProvenance(units));
  const urgency: WindowUrgency = imported ? "normal" : "urgent";

  return { storyId, urgency };
});
