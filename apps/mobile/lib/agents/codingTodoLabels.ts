import type { CodingLabelSource } from "./types";
import { m } from "@reintersect/copy/messages";
import { Array, Option, Schema } from "effect";
import { ongoingLabel, plainActivity, settledLabel } from "./activityLabels";

export const CodingTodos = Schema.Struct({
  todos: Schema.Array(
    Schema.Struct({
      content: Schema.String,
      status: Schema.Literal("pending", "in_progress", "completed"),
      activeForm: Schema.optional(Schema.String),
    }),
  ),
});

export const codingTodosOf = (part: Pick<CodingLabelSource, "input">) =>
  Option.getOrUndefined(Schema.decodeUnknownOption(CodingTodos)(part.input))?.todos;

export const codingTodoActivity = (part: CodingLabelSource) => {
  const todos = codingTodosOf(part) ?? [];

  if (part.state === "output-error")
    return plainActivity("alert", settledLabel(m.agents_activity_todo_couldnt_update_todos()));
  if (part.state === "input-streaming" || part.state === "input-available") {
    const active = Array.findFirst(todos, ({ status }) => status === "in_progress");
    const subject = Option.getOrElse(
      Option.map(active, ({ activeForm, content }) => activeForm ?? content),
      () => "",
    );

    return plainActivity(
      "listTodo",
      ongoingLabel(subject || m.agents_activity_todo_updating_todos()),
    );
  }
  if (todos.length === 0)
    return plainActivity("listTodo", settledLabel(m.agents_activity_todo_cleared_todos()));

  const completed = Array.filter(todos, ({ status }) => status === "completed").length;

  return plainActivity(
    "listTodo",
    settledLabel(m.agents_activity_todo_updated_todos({ completed, total: todos.length })),
  );
};
