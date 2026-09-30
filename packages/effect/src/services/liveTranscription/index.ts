import type { LiveTranscriptionShape } from "./types";
import { Context } from "effect";

export * from "./errors";
export * from "./types";

export class LiveTranscription extends Context.Tag(
  "@reintersect/effect/services/LiveTranscription",
)<LiveTranscription, LiveTranscriptionShape>() {}
