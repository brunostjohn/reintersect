import type { TranscriptPart } from "@reintersect/database/agentTranscript";
import type { AllParts, ChainPart } from "$lib/components/agents/parts/types";
import type { SubagentChainSegment, SubagentTranscriptSegment, TaskPartChunk } from "./types.ts";
import { foldAssistantTranscript } from "@reintersect/database/agentTranscript";
import { Array, Option, Predicate, Record } from "effect";

const toolCallIdOf = (part: AllParts) =>
  Predicate.hasProperty(part, "toolCallId") && Predicate.isString(part.toolCallId)
    ? part.toolCallId
    : undefined;

export const mergeTaskParts = (chunks: ReadonlyArray<TaskPartChunk>) => {
  const merged: AllParts[] = [];
  const indexByToolCallId = new Map<string, number>();

  for (const { parts } of chunks) {
    for (const part of parts) {
      const toolCallId = toolCallIdOf(part);
      const index = toolCallId === undefined ? undefined : indexByToolCallId.get(toolCallId);

      if (index !== undefined) {
        merged[index] = part;
        continue;
      }

      if (toolCallId !== undefined) indexByToolCallId.set(toolCallId, merged.length);
      merged.push(part);
    }
  }

  return merged;
};

export const subagentTranscriptSegments = (chunks: ReadonlyArray<TaskPartChunk>) => {
  const fold = foldAssistantTranscript(mergeTaskParts(chunks) as ReadonlyArray<TranscriptPart>);
  const visibleByAnchor = Array.groupBy(
    Array.filter(fold.items, ({ hidden }) => !hidden),
    ({ segmentAnchor }) => String(segmentAnchor),
  );

  return Array.filterMap(fold.segments, (segment): Option.Option<SubagentTranscriptSegment> => {
    if (segment.kind === "chain") {
      return Option.map(
        Record.get(visibleByAnchor, String(segment.anchor)),
        (visible): SubagentChainSegment => {
          const items = Array.map(visible, ({ part, displayPart, partIndex }) => ({
            part: (displayPart ?? part) as ChainPart,
            partIndex,
          }));

          return {
            type: "chain",
            key: `chain-${segment.anchor}`,
            complete: segment.complete,
            items,
            fullParts: new Map(
              Array.map(items, ({ part, partIndex }) => [partIndex, part] as const),
            ),
          };
        },
      );
    }
    if (segment.part.type !== "text") return Option.none();

    return Option.some({ type: "text", key: `text-${segment.anchor}`, text: segment.part.text });
  });
};
