import type { TaskSpec } from "@reintersect/sdk/internal/cli-kit";
import type { Effect } from "effect";
import type { CreatePromptCancelledError } from "#errors";
import type { ConfirmPrompt, NextSteps, SelectPrompt, TextPrompt } from "#types";

export interface PrompterShape {
  readonly text: (prompt: TextPrompt) => Effect.Effect<string, CreatePromptCancelledError>;
  readonly select: <A extends string>(
    prompt: SelectPrompt<A>,
  ) => Effect.Effect<A, CreatePromptCancelledError>;
  readonly confirm: (prompt: ConfirmPrompt) => Effect.Effect<boolean, CreatePromptCancelledError>;
  readonly session: <A, E, R>(effect: Effect.Effect<A, E, R>) => Effect.Effect<A, E, R>;
}

export interface TaskControls {
  readonly run: <A, E, R>(id: string, effect: Effect.Effect<A, E, R>) => Effect.Effect<A, E, R>;
  readonly skip: (id: string, detail: string) => Effect.Effect<void>;
}

export interface CreateOutputShape {
  readonly intro: (version: string) => Effect.Effect<void>;
  readonly tasks: <A, E, R>(
    tasks: ReadonlyArray<TaskSpec>,
    run: (controls: TaskControls) => Effect.Effect<A, E, R>,
  ) => Effect.Effect<A, E, R>;
  readonly nextSteps: (steps: NextSteps) => Effect.Effect<void>;
  readonly note: (text: string) => Effect.Effect<void>;
  readonly failure: (text: string) => Effect.Effect<void>;
}
