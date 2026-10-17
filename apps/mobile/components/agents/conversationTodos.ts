import { Option, Schema } from "effect";

const ConversationTodosSchema = Schema.Array(
  Schema.Struct({
    id: Schema.String,
    title: Schema.String,
    description: Schema.optional(Schema.String),
    status: Schema.Literal("pending", "in_progress", "completed"),
  }),
);

type ConversationTodos = typeof ConversationTodosSchema.Type;

export type ConversationTodo = ConversationTodos[number];

export type ConversationTodoStatus = ConversationTodo["status"];

const EMPTY_TODOS: ConversationTodos = [];

export const todosFromConversationRow = (row: { todos?: unknown } | undefined) =>
  Option.getOrElse(
    Schema.decodeUnknownOption(ConversationTodosSchema)(row?.todos),
    () => EMPTY_TODOS,
  );
