import type { StoryEditContext } from "./types.ts";
import { PrismaService } from "@reintersect/database";
import { AnalyticsService } from "@reintersect/effect/services";
import { Cause, Effect, Option } from "effect";
import { analyticsRegion, exactEditor } from "./session.ts";

export const captureStoryEditRecorded = Effect.fn("stories.edits.captureRecorded")(
  function* ({ session, story, key }: StoryEditContext) {
    const analytics = yield* AnalyticsService;
    const db = yield* PrismaService;

    const origin = yield* db.storyBlockOrigin.findUnique({
      where: { storyId_blockId: { storyId: session.storyId, blockId: session.blockId } },
      select: { createdByKind: true },
    });
    const editor = yield* Effect.transposeMapOption(exactEditor(session), (memberId) =>
      Effect.map(
        db.member.findUnique({ where: { id: memberId }, select: { id: true, userId: true } }),
        (member) => Option.fromNullable(member),
      ),
    ).pipe(Effect.map(Option.flatten));

    const { organizationId: orgId, audienceTeamId } = story.row;
    const circleId = audienceTeamId ?? undefined;
    const subject = Option.match(editor, {
      onNone: () => analytics.forAgent({ orgId, circleId }),
      onSome: ({ id, userId }) => analytics.forSubject({ memberId: id, orgId, userId, circleId }),
    });

    yield* subject.capture("story_edit_recorded", {
      story_id: session.storyId,
      region: analyticsRegion(session),
      block_created: session.createdFromScratch,
      edited_agent_text: Option.exists(
        Option.fromNullable(origin),
        ({ createdByKind }) => createdByKind === "agent",
      ),
      $insert_id: `story_edit_recorded:${key}`,
    });
  },
  Effect.catchAllCause((cause) =>
    Effect.logWarning("Couldn't record a story edit event", { cause: Cause.pretty(cause) }),
  ),
);
