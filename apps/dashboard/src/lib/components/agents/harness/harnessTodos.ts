import type { ChainPart } from "$lib/components/agents/parts/types";
import type { HarnessToolPart } from "./types";
import { Array, Option, pipe, Schema } from "effect";

const TodoStatus = Schema.Literal("pending", "in_progress", "completed");

const PlanInput = Schema.Struct({
  explanation: Schema.optional(Schema.String),
  plan: Schema.Array(Schema.Struct({ step: Schema.String, status: TodoStatus })),
});

const TaskList = Schema.Struct({
  tasks: Schema.Array(
    Schema.Struct({
      subject: Schema.String,
      status: Schema.Union(TodoStatus, Schema.Literal("deleted")),
      activeForm: Schema.optional(Schema.String),
    }),
  ),
});

interface HarnessTodo {
  readonly content: string;
  readonly status: typeof TodoStatus.Type;
  readonly activeForm: string;
}

const todoWritePart = (part: HarnessToolPart, todos: ReadonlyArray<HarnessTodo>) =>
  ({
    type: "tool-TodoWrite",
    toolCallId: part.toolCallId,
    state: part.state,
    input: { todos },
    ...(part.state === "output-available" ? { output: part.output } : {}),
    ...(part.errorText === undefined ? {} : { errorText: part.errorText }),
    providerExecuted: true,
  }) as ChainPart;

export const planTodoPart = (part: HarnessToolPart) =>
  Option.map(Schema.decodeUnknownOption(PlanInput)(part.input), ({ plan }) =>
    todoWritePart(
      part,
      Array.map(plan, ({ step, status }) => ({ content: step, status, activeForm: step })),
    ),
  );

export const taskListTodoPart = (part: HarnessToolPart) =>
  pipe(
    Option.liftPredicate(part, ({ state }) => state === "output-available"),
    Option.flatMap(({ output }) => Schema.decodeUnknownOption(TaskList)(output)),
    Option.map(({ tasks }) =>
      todoWritePart(
        part,
        Array.filterMap(tasks, ({ subject, status, activeForm }) =>
          status === "deleted"
            ? Option.none()
            : Option.some({ content: subject, status, activeForm: activeForm ?? subject }),
        ),
      ),
    ),
  );
