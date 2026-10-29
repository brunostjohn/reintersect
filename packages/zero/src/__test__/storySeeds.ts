import type { StoryAgentRunState, StoryGate, StoryPhase } from "@reintersect/effect/schema";
import { createId } from "@paralleldrive/cuid2";
import {
  BRUNO_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
  SANDBOX_ORG_ID,
} from "@reintersect/database";
import { Effect } from "effect";
import { gateColumns } from "#helpers/story";

export const STORY_SEED_TIME = Date.UTC(2026, 9, 1, 9);

export const storySeedMinute = (minute: number) => new Date(STORY_SEED_TIME + minute * 60_000);

export interface SeedStoryOptions {
  readonly audienceKind?: "workspace" | "circle" | "pair" | "agentChat" | "member";
  readonly audienceTeamId?: string;
  readonly phase?: StoryPhase;
  readonly waitingOnLabel?: string;
  readonly dismissedAt?: Date;
  readonly mergedIntoStoryId?: string;
  readonly updateRequestedAt?: Date;
}

export const seedStory = Effect.fn("test.seedStory")(function* ({
  audienceKind = "workspace",
  ...story
}: SeedStoryOptions = {}) {
  const db = yield* PrismaService;

  return yield* db.story.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      audienceKind,
      createdByKind: "agent",
      title: "Mobile app",
      lastActivityAt: storySeedMinute(0),
      ...story,
    },
  });
});

interface SeedStoryRowOptions {
  readonly storyId: string;
  readonly gate?: StoryGate | null;
}

interface SeedStorySourceOptions extends SeedStoryRowOptions {
  readonly state?: "active" | "removed" | "gone";
}

export const seedStorySource = Effect.fn("test.seedStorySource")(function* ({
  storyId,
  gate = null,
  state,
}: SeedStorySourceOptions) {
  const db = yield* PrismaService;

  return yield* db.storySource.create({
    data: {
      storyId,
      organizationId: REINTERSECT_ORG_ID,
      kind: "conversation",
      sourceKey: `conv:${createId()}`,
      assignedBy: "machine",
      assignedRule: "similar",
      state,
      occurredAt: storySeedMinute(0),
      lastActivityAt: storySeedMinute(0),
      ...gateColumns(gate),
    },
  });
});

interface SeedStoryMemberRowOptions extends SeedStoryRowOptions {
  readonly memberId: string;
}

interface SeedStoryReactionOptions extends SeedStoryMemberRowOptions {
  readonly emoji?: string;
  readonly anchorKey?: string;
}

export const seedStoryReaction = Effect.fn("test.seedStoryReaction")(function* ({
  storyId,
  memberId,
  gate = null,
  emoji = "👍",
  anchorKey = "story",
}: SeedStoryReactionOptions) {
  const db = yield* PrismaService;

  return yield* db.storyReaction.create({
    data: { storyId, memberId, emoji, anchorKey, ...gateColumns(gate) },
  });
});

interface SeedStoryRunOptions extends SeedStoryMemberRowOptions {
  readonly state?: StoryAgentRunState;
}

export const seedStoryRun = Effect.fn("test.seedStoryRun")(function* ({
  storyId,
  memberId,
  gate = null,
  state,
}: SeedStoryRunOptions) {
  const db = yield* PrismaService;

  return yield* db.storyAgentRun.create({
    data: {
      storyId,
      memberId,
      kind: "prompt",
      state,
      promptBlockId: "prompt-block",
      instruction: "Add the launch date",
      ...gateColumns(gate),
    },
  });
});

interface SeedStoryGuidanceOptions extends SeedStoryRowOptions {
  readonly authorKind?: "agent" | "person";
  readonly authorMemberId?: string;
  readonly status?: "active" | "retired";
  readonly text?: string;
}

export const seedStoryGuidance = Effect.fn("test.seedStoryGuidance")(function* ({
  storyId,
  gate = null,
  authorKind = "agent",
  authorMemberId,
  status,
  text = "Lead with the launch date",
}: SeedStoryGuidanceOptions) {
  const db = yield* PrismaService;

  return yield* db.storyGuidance.create({
    data: {
      storyId,
      organizationId: REINTERSECT_ORG_ID,
      kind: "preference",
      text,
      authorKind,
      authorMemberId,
      status,
      ...gateColumns(gate),
    },
  });
});

export const sandboxBrunoCtx = Effect.gen(function* () {
  const db = yield* PrismaService;

  const member = yield* db.member.findFirstOrThrow({
    where: { organizationId: SANDBOX_ORG_ID, userId: BRUNO_USER_ID },
  });

  return { memberId: member.id, orgId: SANDBOX_ORG_ID, userId: BRUNO_USER_ID };
});
