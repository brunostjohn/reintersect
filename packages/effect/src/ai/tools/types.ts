import type { Tool } from "@effect/ai";
import type { Effect } from "effect";

export type EffectToolFn<T extends Tool.Any> = Effect.fn.Return<
  Tool.Success<T>,
  Tool.Failure<T>,
  Tool.Requirements<T>
>;

export interface ToolEffectContext {
  readonly toolCallId: string;
}
