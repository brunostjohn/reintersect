import { PrismaService } from "@reintersect/database";
import { Effect } from "effect";

export const storyComposing = Effect.fn("collab.auth.storyComposing")(function* (storyId: string) {
  const db = yield* PrismaService;

  const composing = yield* db.story.count({
    where: { id: storyId, composeState: { not: null } },
  });

  return composing > 0;
});
