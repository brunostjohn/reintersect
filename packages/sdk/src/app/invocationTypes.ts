import type {
  ReintersectAppContextConversationSchema,
  ReintersectAppContextMessageSchema,
  ReintersectAppInvocationSurfaceSchema,
  ReintersectAppMessageActionContextSchema,
} from "@reintersect/api/apps";
import type { ReintersectChild, ReintersectElement } from "@reintersect/jsx";
import type { Schema } from "effect";
import type { NoticeSpec } from "./actionTypes";
import type { BlockInsert } from "./blockBase";

export type InvocationVisibility = "public" | "private";

export interface InvocationReply<T extends string = string> {
  readonly visibility: InvocationVisibility;
  readonly content?: ReintersectChild;
  readonly block?: BlockInsert<T> | ReintersectElement;
  readonly notice?: string | NoticeSpec;
}

export interface InvocationNotice {
  readonly notice: string | NoticeSpec;
  readonly visibility?: never;
  readonly content?: never;
  readonly block?: never;
}

export type InvocationAnswer<T extends string = string> = InvocationReply<T> | InvocationNotice;

/** Options for `defer`. */
export interface DeferOptions {
  /**
   * Who sees the app's "is thinking…" row while the deferred work runs. Defaults to `"private"`:
   * only the member who ran it. `"public"` is opt-in because it shows the whole circle or direct
   * message which command or action ran, with its options. The answer keeps its own `visibility`.
   */
  readonly visibility?: InvocationVisibility;
}

export interface ProgressOptions {
  readonly visibility?: InvocationVisibility;
}

export type InvocationProgress<A> = AsyncGenerator<
  A,
  // biome-ignore lint/suspicious/noConfusingVoidType: a progress generator may finish without a last answer
  InvocationAnswer | void,
  never
>;

export type InvocationHandlerResult<R> = R | Promise<R> | InvocationProgress<R>;

export interface DeferredTask {
  readonly run: (() => unknown) | undefined;
  readonly visibility: InvocationVisibility;
}

export interface InvocationDeferred<A = never> {
  readonly "~reintersect/deferred": DeferredTask;
  readonly "~answer"?: A;
}

export type InvocationResult =
  // biome-ignore lint/suspicious/noConfusingVoidType: an invocation may finish without an answer
  void | InvocationAnswer | InvocationDeferred<InvocationAnswer>;

/**
 * Answers after the delivery returns. The thinking row is private to the member who ran the command
 * or action unless `options.visibility` is `"public"`.
 */
export type Defer = <A extends InvocationAnswer = never>(
  task?: () => A | PromiseLike<A>,
  options?: DeferOptions,
) => InvocationDeferred<A>;

export interface InvocationRef {
  readonly id: string;
  readonly interactionToken: string;
}

export type InvocationSurface = Schema.Schema.Type<typeof ReintersectAppInvocationSurfaceSchema>;

export type MessageActionContextLevel = Schema.Schema.Type<
  typeof ReintersectAppMessageActionContextSchema
>;

export type ContextMessage = Schema.Schema.Type<typeof ReintersectAppContextMessageSchema>;

export type ContextConversation = Schema.Schema.Type<
  typeof ReintersectAppContextConversationSchema
>;

export interface MessageLevelContext {
  readonly level: "message";
  readonly message: ContextMessage;
}

export interface ThreadLevelContext {
  readonly level: "thread";
  readonly message: ContextMessage;
  readonly thread: ReadonlyArray<ContextMessage>;
}

export interface ConversationLevelContext {
  readonly level: "conversation";
  readonly message: ContextMessage;
  readonly conversation?: ContextConversation;
  readonly surrounding?: ReadonlyArray<ContextMessage>;
}

interface ContextLevelsUpTo {
  readonly message: "message";
  readonly thread: "message" | "thread";
  readonly conversation: "message" | "thread" | "conversation";
}

export type MessageActionContextData<L extends MessageActionContextLevel> = Extract<
  MessageLevelContext | ThreadLevelContext | ConversationLevelContext,
  { readonly level: ContextLevelsUpTo[L] }
>;

type AnswerRequires<R> = R extends { readonly block: BlockInsert<infer T> } ? `block:${T}` : never;

export type ResultRequires<R> =
  R extends InvocationDeferred<infer A> ? AnswerRequires<A> : AnswerRequires<R>;
