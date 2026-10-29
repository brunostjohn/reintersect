import { type Prisma, PrismaService } from "@reintersect/database";
import { STORY_UNGATED_KEY, type StoryGate, StoryGateSchema } from "@reintersect/effect/schema";
import { Effect, Option, Schema } from "effect";

export const STORY_MEMORY_STEER_SELECT = {
  id: true,
  organizationId: true,
  storyId: true,
  kind: true,
  memberId: true,
  gateKey: true,
  blockId: true,
  region: true,
  anchor: true,
  instruction: true,
  beforeText: true,
  afterText: true,
  createdAt: true,
} satisfies Prisma.StorySteerSelect;

export const loadStoryMemorySteer = Effect.fn("stories.memory.loadSteer")(function* (
  steerId: string,
) {
  const db = yield* PrismaService;

  const steer = yield* db.storySteer.findUnique({
    where: { id: steerId },
    select: STORY_MEMORY_STEER_SELECT,
  });

  return Option.fromNullable(steer);
});

export const steerGateOf = (gateKey: string) =>
  gateKey === STORY_UNGATED_KEY
    ? Option.some(Option.none<StoryGate>())
    : Option.map(Schema.decodeOption(StoryGateSchema)(gateKey), Option.some);

export const loadAuthorUserId = Effect.fn("stories.memory.loadAuthorUserId")(function* (
  memberId: string | null,
) {
  const db = yield* PrismaService;

  const author = yield* Effect.transposeMapOption(Option.fromNullable(memberId), (id) =>
    db.member.findUnique({ where: { id }, select: { userId: true } }),
  );

  return Option.getOrUndefined(Option.flatMapNullable(author, (row) => row?.userId));
});
