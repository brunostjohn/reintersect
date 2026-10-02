import type { RootAssistantMessage, RootEvent } from "./types";
import { Array, Option, pipe, Schema } from "effect";

type RootAssistantEvent = RootEvent & { readonly assistantMessage: RootAssistantMessage };

const PersistedSummary = Schema.Struct({
  lastSegment: Schema.NullOr(
    Schema.Struct({
      anchor: Schema.Number,
      kind: Schema.Literal("chain", "text", "error", "update", "outcome"),
      complete: Schema.Boolean,
      firstStepIndex: Schema.Number,
      lastStepIndex: Schema.Number,
      summary: Schema.NullOr(
        Schema.Struct({ startedAt: Schema.optional(Schema.Number), chainOrdinal: Schema.Number }),
      ),
    }),
  ),
  chainCount: Schema.Number,
  fileChangeFingerprints: Schema.mutable(Schema.Array(Schema.String)),
});

const decodePersistedSummary = Schema.decodeUnknownOption(PersistedSummary);

const isAssistantEvent = (event: RootEvent): event is RootAssistantEvent =>
  event.assistantMessage != null;

const resumeTargetOf = ({ id, sortPath, assistantMessage }: RootAssistantEvent) => {
  const { lastSegment, chainCount, fileChangeFingerprints } = Option.getOrElse(
    decodePersistedSummary(assistantMessage.transcriptSummary),
    () => ({ lastSegment: null, chainCount: 0, fileChangeFingerprints: [] }),
  );

  return {
    messageId: assistantMessage.id,
    persisted: {
      parentEvent: { id, sortPath },
      persistedSteps: assistantMessage.persistedSteps,
      persistedParts: assistantMessage.persistedParts,
      lastSegment,
      chainCount,
      fileChangeFingerprints,
    },
  };
};

export const latestResumeTarget = (events: readonly RootEvent[]) =>
  pipe(Array.findLast(events, isAssistantEvent), Option.map(resumeTargetOf), Option.getOrUndefined);

export const resumeTargets = (events: readonly RootEvent[]) =>
  pipe(events, Array.filter(isAssistantEvent), Array.map(resumeTargetOf));
