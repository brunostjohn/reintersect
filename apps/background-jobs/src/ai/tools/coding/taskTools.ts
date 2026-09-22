import { Tool } from "@effect/ai";
import { InvocationStatus } from "@reintersect/effect/ai";
import { Schema } from "effect";
import { CodingToolDependencies, CodingToolFailure } from "./common";
import { TasksResult } from "./schemas";

const TaskIds = Schema.optional(
  Schema.Array(
    Schema.String.pipe(
      Schema.minLength(1),
      Schema.maxLength(256),
      Schema.annotations({ description: "Background task id." }),
    ),
  ).pipe(
    Schema.maxItems(50),
    Schema.annotations({
      description:
        "Task ids from OpenRepository (setup.taskId), StartCommand/RunCommand/RunCode (taskId), or GetWorkStatus. Omit for every task still running in this conversation.",
    }),
  ),
);

export const AwaitTasks = Tool.make("AwaitTasks", {
  dependencies: CodingToolDependencies,
  parameters: {
    taskIds: TaskIds,
    waitMilliseconds: Schema.optional(
      Schema.Int.pipe(
        Schema.between(250, 600_000),
        Schema.annotations({
          description:
            "Upper bound in milliseconds (250 to 600000, default 120000). Returns early once every listed task is terminal.",
        }),
      ),
    ),
  },
  description:
    "Block until every listed background task (repository setup, background command, or a RunCommand that outlived its wait) reaches a terminal state or the bound elapses, then return each task's state and summary. Use it when nothing else useful can be done before those results exist.",
  success: TasksResult,
  failure: CodingToolFailure,
})
  .annotate(Tool.Title, "Wait for tasks")
  .annotate(InvocationStatus, {
    invoking: "Waiting for background tasks",
    invoked: "Waited for background tasks",
  })
  .annotate(Tool.Readonly, true)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true)
  .annotate(Tool.OpenWorld, false);

export const CheckTasks = Tool.make("CheckTasks", {
  dependencies: CodingToolDependencies,
  parameters: { taskIds: TaskIds },
  description:
    "Return the current state and summary of background tasks immediately without waiting. Use it once before a decision, never in a polling loop; prefer AwaitTasks when you have nothing else to do.",
  success: TasksResult,
  failure: CodingToolFailure,
})
  .annotate(Tool.Title, "Check tasks")
  .annotate(InvocationStatus, {
    invoking: "Checking background tasks",
    invoked: "Checked background tasks",
  })
  .annotate(Tool.Readonly, true)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true)
  .annotate(Tool.OpenWorld, false);
