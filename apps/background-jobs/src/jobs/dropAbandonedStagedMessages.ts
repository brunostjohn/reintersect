import { PrismaService, STAGED_MESSAGE_SWEEP_AGE } from "@reintersect/database";
import { Clock, Duration, Effect } from "effect";
import { DropAbandonedStagedMessagesDefinition } from "#jobDefinitions/dropAbandonedStagedMessages";
import { implementJob } from "#lib/jobs/index";

export const DropAbandonedStagedMessages = implementJob(DropAbandonedStagedMessagesDefinition, {
  run: Effect.fn("jobs.dropAbandonedStagedMessages")(function* () {
    const db = yield* PrismaService;

    const nowMs = yield* Clock.currentTimeMillis;
    const abandoned = {
      uploadStaged: true,
      createdAt: { lt: new Date(nowMs - Duration.toMillis(STAGED_MESSAGE_SWEEP_AGE)) },
    };
    const [comments, directMessages] = yield* Effect.all(
      [
        db.teamMessageBoardPostComment.deleteMany({ where: abandoned }),
        db.memberChatMessage.deleteMany({ where: abandoned }),
      ],
      { concurrency: 2 },
    );

    yield* Effect.annotateCurrentSpan({
      "staged_messages.dropped_comments": comments.count,
      "staged_messages.dropped_direct_messages": directMessages.count,
    });
  }),
});
