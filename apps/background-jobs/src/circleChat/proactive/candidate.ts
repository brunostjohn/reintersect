import { Clock, Effect, Match, Schema } from "effect";
import { utcDay } from "#circleChat/periodicJobs";
import { CircleChatPeriodicScheduling } from "#circleChat/periodicScheduling";

export const ProactiveCandidateSchema = Schema.Union(
  Schema.TaggedStruct("reopens", { postId: Schema.String, messageId: Schema.String }),
  Schema.TaggedStruct("same_topic", { postId: Schema.String }),
  Schema.TaggedStruct("answerable", { postId: Schema.String, messageId: Schema.String }),
  Schema.TaggedStruct("stuck", { postId: Schema.String }),
);

export type ProactiveCandidate = typeof ProactiveCandidateSchema.Type;

export const proactiveCandidateKey = (candidate: ProactiveCandidate, nowMs: number) =>
  Match.value(candidate).pipe(
    Match.tagsExhaustive({
      reopens: ({ postId, messageId }) => `reopens-${postId}-${messageId}`,
      answerable: ({ postId, messageId }) => `answerable-${postId}-${messageId}`,
      same_topic: ({ postId }) => `same_topic-${postId}-${utcDay(nowMs)}`,
      stuck: ({ postId }) => `stuck-${postId}-${utcDay(nowMs)}`,
    }),
  );

export interface ScheduleProactiveCandidateOptions {
  readonly teamId: string;
  readonly candidate: ProactiveCandidate;
}

export const scheduleProactiveCandidate = Effect.fn("circleChat.proactive.schedule")(function* ({
  teamId,
  candidate,
}: ScheduleProactiveCandidateOptions) {
  const scheduling = yield* CircleChatPeriodicScheduling;
  const nowMs = yield* Clock.currentTimeMillis;

  yield* scheduling.proactiveCheck({
    teamId,
    requestKey: proactiveCandidateKey(candidate, nowMs),
    candidate,
  });
});
