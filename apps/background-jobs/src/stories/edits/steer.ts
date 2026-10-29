import type { StoryEditContext } from "./types.ts";
import { PrismaService } from "@reintersect/database";
import { STORY_UNGATED_KEY } from "@reintersect/effect/schema";
import { Effect, Option } from "effect";
import { exactEditor } from "./session.ts";
import { editAnchor, storyBlockText } from "./text.ts";

export const storyEditSteerId = (key: string) => `edit:${key}`;

export const editSteerRow = ({ session, story, key }: StoryEditContext) => {
  const before = storyBlockText(session.before);
  const after = storyBlockText(session.after);

  return {
    id: storyEditSteerId(key),
    organizationId: story.row.organizationId,
    storyId: session.storyId,
    kind: "edit" as const,
    memberId: Option.getOrNull(exactEditor(session)),
    gateKey: session.gate ?? STORY_UNGATED_KEY,
    blockId: session.blockId,
    region: session.region,
    anchor: Option.getOrUndefined(editAnchor({ before, after })),
    beforeText: Option.getOrNull(before),
    afterText: Option.getOrNull(after),
    createdAt: new Date(session.endedAt),
  };
};

export const recordEditSteer = Effect.fn("stories.edits.recordSteer")(function* (
  context: StoryEditContext,
) {
  const db = yield* PrismaService;

  const row = editSteerRow(context);
  const { count } = yield* db.storySteer.createMany({ data: [row], skipDuplicates: true });

  yield* Effect.annotateCurrentSpan({
    "story.steer.recorded": count > 0,
    "story.steer.attributed": row.memberId !== null,
    "story.steer.anchored": row.anchor !== undefined,
  });

  return row.id;
});
