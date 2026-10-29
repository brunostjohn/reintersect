import type {
  ComposeFailure,
  ComposingStory,
  FindStoryThreadRequest,
  ThreadCandidate,
  ThreadJudgeUnit,
} from "./types.ts";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, HashMap, Option } from "effect";
import { embedTexts } from "#ai/embeddings";
import { loadSourceLabels } from "#stories/assign/labels";
import { storiesJobsEnabled, storyEmbeddingModel } from "#stories/config";
import { STORY_EMBEDDING_DIMENSIONS } from "#stories/themes/types";
import { STORY_THREAD_MIN_UNITS } from "#stories/thread/contract";
import { loadThreadCandidates } from "./candidates.ts";
import { loadComposingStory, settleComposeOutcome } from "./compose.ts";
import { writeFoundThread } from "./found.ts";
import { pickThread } from "./judge.ts";
import { ComposeOutcome, ThreadVerdict } from "./types.ts";

const UNTITLED = "Untitled";

const loadRequesterSession = Effect.fn("stories.thread.requesterSession")(function* (
  story: ComposingStory,
) {
  const db = yield* PrismaService;

  const member = yield* db.member.findFirst({
    where: { id: story.requesterId, organizationId: story.organizationId, deactivated: false },
    select: { userId: true },
  });

  return Option.map(Option.fromNullable(member), ({ userId }) => ({
    memberId: story.requesterId,
    orgId: story.organizationId,
    userId,
  }));
});

const embedRequest = Effect.fn("stories.thread.embedRequest")(function* (story: ComposingStory) {
  const model = yield* storyEmbeddingModel;

  const { vectors } = yield* embedTexts({
    model,
    texts: [story.prompt],
    dimensions: STORY_EMBEDDING_DIMENSIONS,
    observability: {
      spanName: "stories_thread_request_embedding",
      properties: { organization_id: story.organizationId },
    },
  });

  return Option.getOrElse(Array.head(vectors), () => Array.empty<number>());
});

const loadJudgeUnits = Effect.fn("stories.thread.judgeUnits")(function* (
  story: ComposingStory,
  candidates: ReadonlyArray<ThreadCandidate>,
) {
  const labels = yield* loadSourceLabels({
    organizationId: story.organizationId,
    refs: Array.map(candidates, ({ sourceKey, kind, sourceId }) => ({
      sourceKey,
      kind,
      id: sourceId,
    })),
  });

  return Array.map(candidates, (candidate, index): ThreadJudgeUnit => {
    const label = HashMap.get(labels, candidate.sourceKey);

    return {
      handle: `u${index + 1}`,
      candidate,
      title: Option.getOrElse(
        Option.map(label, ({ title }) => title),
        () => UNTITLED,
      ),
      summary: Option.flatMap(label, ({ line }) => line),
      place: Option.flatMap(label, ({ place }) => place),
    };
  });
});

const verdictFor = Effect.fn("stories.thread.verdict")(function* (story: ComposingStory) {
  const session = yield* loadRequesterSession(story);

  if (Option.isNone(session)) return ThreadVerdict.Empty();

  const vector = yield* embedRequest(story);
  const candidates = yield* loadThreadCandidates({ session: session.value, vector });

  if (candidates.length < STORY_THREAD_MIN_UNITS) return ThreadVerdict.Empty();

  const units = yield* loadJudgeUnits(story, candidates);

  return yield* pickThread({
    organizationId: story.organizationId,
    storyId: story.id,
    request: story.prompt,
    units,
    privacy: true,
  });
});

const failFinding = (story: ComposingStory, failure: ComposeFailure) =>
  settleComposeOutcome({ story, from: "finding", outcome: ComposeOutcome.Failed({ failure }) });

const loadFinding = Effect.fn("stories.thread.loadFinding")(function* (storyId: string) {
  const composing = yield* loadComposingStory(storyId);

  return Option.filter(composing, ({ state }) => state === "finding");
});

export const findStoryThread = Effect.fn("stories.thread.find")(function* ({
  storyId,
}: FindStoryThreadRequest) {
  const enabled = yield* storiesJobsEnabled;

  const finding = yield* loadFinding(storyId);

  if (Option.isNone(finding)) {
    return yield* Effect.logInfo("No story is waiting for its thread; skipped", { storyId });
  }

  const { story } = finding.value;

  if (!enabled) return yield* failFinding(story, "stories_off");

  const verdict = yield* verdictFor(story).pipe(
    Effect.asSome,
    Effect.catchTag("StoryTaskFailedError", ({ reason }) =>
      Effect.as(
        Effect.logWarning("The thread judge failed; the story can be retried", {
          storyId,
          reason,
        }),
        Option.none<ThreadVerdict>(),
      ),
    ),
  );

  if (Option.isNone(verdict)) return yield* failFinding(story, "model_failed");

  yield* ThreadVerdict.$match(verdict.value, {
    Empty: () => settleComposeOutcome({ story, from: "finding", outcome: ComposeOutcome.Empty() }),
    Found: ({ units }) => writeFoundThread({ story, units }),
  });
});

export const failFindingStory = Effect.fn("stories.thread.failFinding")(function* ({
  storyId,
}: FindStoryThreadRequest) {
  const finding = yield* loadFinding(storyId);

  yield* Effect.transposeMapOption(finding, ({ story }) => failFinding(story, "model_failed"));
});
