import type { BackOffGuidanceOptions, GuidanceBackoff, GuidanceBackoffKey } from "./types.ts";
import { Clock, Duration, Effect, Option, Schema } from "effect";
import { tryRedis } from "#lib/notifications/redis";
import {
  STORY_GUIDANCE_BACKOFF_BASE,
  STORY_GUIDANCE_BACKOFF_CAP,
  STORY_GUIDANCE_BACKOFF_TTL,
} from "./contract.ts";

const GuidanceBackoffSchema = Schema.parseJson(
  Schema.Struct({ failures: Schema.Int, retryAt: Schema.Number }),
);

const backoffKey = ({ storyId, gateKey }: GuidanceBackoffKey) =>
  `reintersect::stories::distill::{${storyId}}::guidance::${gateKey}`;

const backoffDelayMs = (failures: number) =>
  Math.min(
    Duration.toMillis(STORY_GUIDANCE_BACKOFF_BASE) * 2 ** Math.max(0, failures - 1),
    Duration.toMillis(STORY_GUIDANCE_BACKOFF_CAP),
  );

export const loadGuidanceBackoff = Effect.fn("stories.distill.loadGuidanceBackoff")(function* (
  key: GuidanceBackoffKey,
) {
  const stored = yield* tryRedis((client) => client.get(backoffKey(key)));

  return Option.flatMap(Option.fromNullable(stored), (value) =>
    Schema.decodeUnknownOption(GuidanceBackoffSchema)(value),
  );
});

export const backOffGuidance = Effect.fn("stories.distill.backOffGuidance")(function* ({
  key,
  previous,
}: BackOffGuidanceOptions) {
  const nowMs = yield* Clock.currentTimeMillis;

  const failures = Option.match(previous, {
    onNone: () => 1,
    onSome: (backoff) => backoff.failures + 1,
  });
  const next = {
    failures,
    retryAt: nowMs + backoffDelayMs(failures),
  } satisfies GuidanceBackoff;

  yield* tryRedis((client) =>
    client.set(
      backoffKey(key),
      JSON.stringify(next),
      "PX",
      Duration.toMillis(STORY_GUIDANCE_BACKOFF_TTL),
    ),
  );
  yield* Effect.annotateCurrentSpan("stories.distill.guidance_failures", failures);

  return next;
});

export const clearGuidanceBackoff = (key: GuidanceBackoffKey) =>
  tryRedis((client) => client.del(backoffKey(key))).pipe(Effect.asVoid);
