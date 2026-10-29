import type { EditedStory } from "./types.ts";
import { type Prisma, PrismaService } from "@reintersect/database";
import { Effect, Option } from "effect";
import { audienceOf } from "#stories/assign/candidates";

export const EDITED_STORY_SELECT = {
  id: true,
  organizationId: true,
  emoji: true,
  title: true,
  audienceKind: true,
  audienceTeamId: true,
  audiencePairAId: true,
  audiencePairBId: true,
  audienceAgentConversationId: true,
  audienceMemberId: true,
} satisfies Prisma.StorySelect;

export const loadEditedStory = Effect.fn("stories.edits.loadStory")(function* (storyId: string) {
  const db = yield* PrismaService;

  const row = yield* db.story.findUnique({ where: { id: storyId }, select: EDITED_STORY_SELECT });

  return Option.flatMap(Option.fromNullable(row), (found) =>
    Option.map(audienceOf(found), (audience): EditedStory => ({ row: found, audience })),
  );
});
