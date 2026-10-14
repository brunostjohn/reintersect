import type { StructuringMessage } from "#circleChat/types";
import { Array, Effect } from "effect";

export interface PlacementLatencyOptions {
  readonly targets: Array.NonEmptyReadonlyArray<StructuringMessage>;
  readonly startedAtMs: number;
  readonly loadedAtMs: number;
  readonly modelledAtMs: number;
  readonly appliedAtMs: number;
}

export const annotatePlacementLatency = ({
  targets,
  startedAtMs,
  loadedAtMs,
  modelledAtMs,
  appliedAtMs,
}: PlacementLatencyOptions) => {
  const oldestAtMs = Date.parse(Array.headNonEmpty(targets).message.createdAt);
  const newestAtMs = Date.parse(Array.lastNonEmpty(targets).message.createdAt);

  return Effect.annotateCurrentSpan({
    "circle_chat.latency.wait_ms": Math.max(0, startedAtMs - oldestAtMs),
    "circle_chat.latency.load_ms": loadedAtMs - startedAtMs,
    "circle_chat.latency.model_ms": modelledAtMs - loadedAtMs,
    "circle_chat.latency.apply_ms": appliedAtMs - modelledAtMs,
    "circle_chat.latency.oldest_message_ms": Math.max(0, appliedAtMs - oldestAtMs),
    "circle_chat.latency.newest_message_ms": Math.max(0, appliedAtMs - newestAtMs),
  });
};
