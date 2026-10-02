import type { TranscriptItem, TranscriptSegment } from "#agentTranscript/types";
import { Array, Order, pipe } from "effect";

export interface AssembleAssistantPartsOptions {
  segments: readonly TranscriptSegment[];
  items: readonly TranscriptItem[];
}

export const assembleAssistantParts = ({ segments, items }: AssembleAssistantPartsOptions) =>
  pipe(
    Array.flatMap(segments, (segment) =>
      segment.kind === "chain" ? [] : [{ partIndex: segment.anchor, part: segment.part }],
    ),
    Array.appendAll(items),
    Array.sort(
      Order.mapInput(Order.number, ({ partIndex }: Pick<TranscriptItem, "partIndex">) => partIndex),
    ),
    Array.map(({ part }) => part),
  );
