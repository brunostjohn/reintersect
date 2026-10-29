import type { ScheduledJob } from "#exports/services/jobScheduling";
import { OpenRouterClient } from "@effect/ai-openrouter";
import { AiObservabilityDisabled } from "@reintersect/effect/services";
import { RedisTestLayer } from "@reintersect/effect/test/redis";
import { Array, Effect, Layer, Option, Schema } from "effect";
import { StoryScheduling } from "#stories/scheduling";
import { STORY_EMBEDDING_DIMENSIONS } from "#stories/themes/types";
import { BackgroundJobsTest, BackgroundJobsTestLayer } from "#testFixtures/backgroundJobs";

interface EmbeddingsRequest {
  readonly model: string;
  readonly input: unknown;
}

const vectorFor = (text: string) =>
  Array.makeBy(STORY_EMBEDDING_DIMENSIONS, (index) => (index === 0 ? text.length : 1));

export const StoryEmbeddingsTestLayer = Layer.merge(
  Layer.succeed(OpenRouterClient.OpenRouterClient, {
    client: {
      createEmbeddings: (request: EmbeddingsRequest) => {
        const texts = Schema.decodeUnknownSync(Schema.Array(Schema.String))(request.input);

        return Effect.succeed({
          object: "list",
          model: request.model,
          data: Array.map(texts, (text, index) => ({
            object: "embedding",
            embedding: vectorFor(text),
            index,
          })),
          usage: { prompt_tokens: texts.length, total_tokens: texts.length, cost: 0 },
        });
      },
    },
  } as never),
  AiObservabilityDisabled,
);

export const StorySchedulingTestLayer = StoryScheduling.DefaultWithoutDependencies.pipe(
  Layer.provideMerge(Layer.merge(BackgroundJobsTestLayer, RedisTestLayer)),
);

export const scheduledStoryJobs = <A, I>(
  jobId: ScheduledJob["jobId"],
  payload: Schema.Schema<A, I>,
) =>
  Effect.flatMap(BackgroundJobsTest, ({ getScheduledJobs }) =>
    Effect.map(getScheduledJobs, (jobs) =>
      Array.filterMap(jobs, (job) =>
        Option.map(
          Option.filter(
            Schema.decodeUnknownOption(payload)(job.payload),
            () => job.jobId === jobId,
          ),
          (decoded) => ({
            payload: decoded,
            idempotencyKey: job.idempotencyKey,
            delay: job.options.delay,
          }),
        ),
      ),
    ),
  );
