import {
  ALL_HANDS_TEAM_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { STORY_PHASE_RANK, type StoryGate, type StoryPhase } from "@reintersect/effect/schema";
import { AnalyticsService } from "@reintersect/effect/services";
import { gateColumns } from "@reintersect/zero/helpers";
import { Array, Duration, Effect, Layer, Ref } from "effect";
import { seedConversation } from "#circleChat/proactive/testFixtures";
import { linkToImport } from "#stories/provenanceTestFixtures";

export const QUIET_NOW = Date.parse("2026-10-24T12:00:00.000Z");

export const QUIET_OUTSIDE_PERSON_ID = "quiet-outside-person";

const DAY = Duration.toMillis(Duration.days(1));

export const quietDaysAgo = (days: number) => new Date(QUIET_NOW - days * DAY);

export interface CapturedPhaseEvent {
  readonly event: string;
  readonly properties: unknown;
}

export const phaseAnalyticsFake = Effect.map(
  Ref.make<ReadonlyArray<CapturedPhaseEvent>>([]),
  (captured) => ({
    captured: Ref.get(captured),
    layer: Layer.succeed(AnalyticsService, {
      forAgent: () => ({
        capture: (event: string, properties: unknown) =>
          Ref.update(captured, Array.append({ event, properties })),
      }),
    } as never),
  }),
);

export interface SeedQuietStoryOptions {
  readonly title: string;
  readonly phase: StoryPhase;
  readonly phaseSource?: "machine" | "person";
  readonly phaseChangedAt: Date;
  readonly lastActivityAt: Date;
  readonly dismissed?: boolean;
}

export const seedQuietStory = ({
  title,
  phase,
  phaseSource = "machine",
  phaseChangedAt,
  lastActivityAt,
  dismissed = false,
}: SeedQuietStoryOptions) =>
  Effect.flatMap(PrismaService, (db) =>
    db.story.create({
      data: {
        organizationId: REINTERSECT_ORG_ID,
        audienceKind: "workspace",
        title,
        createdByKind: "agent",
        phase,
        phaseRank: STORY_PHASE_RANK[phase],
        phaseSource,
        phaseChangedAt,
        waitingOnMemberIds: phase === "waiting" ? [FABIA_MEMBER_ID] : [],
        waitingOnPersonIds: phase === "waiting" ? [QUIET_OUTSIDE_PERSON_ID] : [],
        waitingOnProbablePersonIds: phase === "waiting" ? [QUIET_OUTSIDE_PERSON_ID] : [],
        lastActivityAt,
        dismissedAt: dismissed ? phaseChangedAt : null,
      },
      select: { id: true },
    }),
  );

export interface SeedQuietSourceOptions {
  readonly storyId: string;
  readonly key: string;
  readonly lastActivityAt: Date;
  readonly gate: StoryGate | null;
  readonly postId?: string;
}

export const seedQuietSource = ({
  storyId,
  key,
  lastActivityAt,
  gate,
  postId,
}: SeedQuietSourceOptions) =>
  Effect.flatMap(PrismaService, (db) =>
    db.storySource.create({
      data: {
        storyId,
        organizationId: REINTERSECT_ORG_ID,
        kind: "conversation",
        sourceKey: `conv:quiet-${key}`,
        postId: postId ?? null,
        ...gateColumns(gate),
        assignedBy: "machine",
        assignedRule: "cluster",
        state: "active",
        occurredAt: lastActivityAt,
        lastActivityAt,
      },
    }),
  );

export const seedImportedQuietPost = Effect.gen(function* () {
  const postId = yield* seedConversation(ALL_HANDS_TEAM_ID);

  yield* linkToImport({ teamId: ALL_HANDS_TEAM_ID, postIds: [postId] });

  return postId;
});
