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

export interface InvocationStatusText {
  readonly invoking: string;
  readonly invoked: string;
}

export type InvocationMeta = {
  readonly "openai/toolInvocation/invoking": string;
  readonly "openai/toolInvocation/invoked": string;
};
