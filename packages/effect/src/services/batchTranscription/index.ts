import type { BatchTranscriptionShape } from "./types";
import { Context } from "effect";

export * from "./errors";
export * from "./types";

export class BatchTranscription extends Context.Tag(
  "@reintersect/effect/services/BatchTranscription",
)<BatchTranscription, BatchTranscriptionShape>() {}
