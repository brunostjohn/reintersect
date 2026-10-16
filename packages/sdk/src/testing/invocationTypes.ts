import type { NoticeSpec } from "#app/actionTypes";
import type { CommandOptionValue } from "#app/commandTypes";
import type { ContextConversation, InvocationSurface } from "#app/invocationTypes";
import type { TestMessage } from "./types";

export interface InvocationOutcomeAnswer {
  readonly visibility: "public" | "private";
  readonly content?: Readonly<Record<string, unknown>>;
  readonly block?: { readonly type: string; readonly props: Readonly<Record<string, unknown>> };
  readonly notice?: NoticeSpec;
}

export interface AnsweredInvocation extends InvocationOutcomeAnswer {
  readonly status: "answered";
  readonly interactionToken: string;
}

export interface DeferredInvocation {
  readonly status: "deferred";
  readonly visibility: "public" | "private";
  readonly interactionToken: string;
}

export type InvocationOutcome = AnsweredInvocation | DeferredInvocation;

export interface TestAnswers {
  readonly answers: ReadonlyArray<InvocationOutcomeAnswer>;
  readonly final: boolean;
}

export interface AnswerLog extends TestAnswers {
  readonly invokedAt: number;
  readonly acceptedAt: number;
}

export type AnswerMatcher = (answer: InvocationOutcomeAnswer) => boolean;

export interface TestInvocationOptions {
  readonly surface?: InvocationSurface;
}

export interface TestActionContext {
  readonly thread?: ReadonlyArray<TestMessage>;
  readonly conversation?: Partial<Omit<ContextConversation, "messages">> & {
    readonly messages?: ReadonlyArray<TestMessage>;
  };
  readonly surrounding?: ReadonlyArray<TestMessage>;
}

export interface TestMessageActionOptions extends TestInvocationOptions {
  readonly context?: TestActionContext;
}

export type TestCommandOptions = Readonly<Record<string, CommandOptionValue>>;
