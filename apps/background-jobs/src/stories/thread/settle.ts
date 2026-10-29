import { PrismaService } from "@reintersect/database";
import { AnalyticsService } from "@reintersect/effect/services";
import { Effect, Option } from "effect";
import { loadComposingStory, notifyRequester, settleComposeOutcome } from "./compose.ts";
import { storyHasLiveViewer } from "./presence.ts";
import { ComposeOutcome } from "./types.ts";

const COMPOSE_CLEARED = {
  composeState: null,
  composePrompt: null,
  composeFailure: null,
  composeRequestedByMemberId: null,
};

export interface SettleWrittenStoryOptions {
  readonly storyId: string;
  readonly written: boolean;
}

export const settleWrittenStory = Effect.fn("stories.thread.settleWritten")(function* ({
  storyId,
  written,
}: SettleWrittenStoryOptions) {
  const db = yield* PrismaService;
  const analytics = yield* AnalyticsService;

  if (!written) return;

  const writing = Option.filter(
    yield* loadComposingStory(storyId),
    ({ state }) => state === "writing",
  );

  if (Option.isNone(writing)) return;

  const { story } = writing.value;
  const present = yield* storyHasLiveViewer(storyId);
  const { count } = yield* db.story.updateMany({
    where: { id: storyId, composeState: "writing" },
    data: COMPOSE_CLEARED,
  });

  if (count === 0) return;

  const sourceCount = yield* db.storySource.count({ where: { storyId, state: "active" } });
  const requester = yield* db.member.findUnique({
    where: { id: story.requesterId },
    select: { userId: true },
  });

  yield* Effect.transposeMapOption(Option.fromNullable(requester), ({ userId }) =>
    analytics
      .forSubject({ userId, memberId: story.requesterId, orgId: story.organizationId })
      .capture("story_thread_created", { story_id: storyId, source_count: sourceCount }),
  );
  yield* notifyRequester({ story, notice: "ready", present });
});

export const failWritingStory = Effect.fn("stories.thread.failWriting")(function* (
  storyId: string,
) {
  const writing = Option.filter(
    yield* loadComposingStory(storyId),
    ({ state }) => state === "writing",
  );

  yield* Effect.transposeMapOption(writing, ({ story }) =>
    settleComposeOutcome({
      story,
      from: "writing",
      outcome: ComposeOutcome.Failed({ failure: "model_failed" }),
    }),
  );
});
