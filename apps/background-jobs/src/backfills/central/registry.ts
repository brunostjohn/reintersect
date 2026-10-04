import { Array, Effect, Option } from "effect";
import { AgentTranscriptsBackfill } from "./agentTranscripts";
import {
  FailedVideoIngestsBackfill,
  ImageTransformBackfill,
  PageRenderBackfill,
  VideoFileNodesBackfill,
} from "./media";
import { AgentMemoryBackfill } from "./memory";
import { BackfillNotFound } from "./types";

export const BACKFILLS = [
  PageRenderBackfill,
  ImageTransformBackfill,
  VideoFileNodesBackfill,
  FailedVideoIngestsBackfill,
  AgentMemoryBackfill,
  AgentTranscriptsBackfill,
] as const;

export const findBackfill = (id: string) =>
  Array.findFirst(BACKFILLS, (definition) => definition.id === id).pipe(
    Option.match({
      onNone: () => Effect.fail(new BackfillNotFound({ message: "Unknown backfill." })),
      onSome: Effect.succeed,
    }),
  );
