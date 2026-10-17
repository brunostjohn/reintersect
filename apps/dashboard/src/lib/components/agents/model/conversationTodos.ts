import { Option, Schema } from "effect";

export const ConversationTodoSchema = Schema.Struct({
  id: Schema.String,
  title: Schema.String,
  description: Schema.optional(Schema.String),
  status: Schema.Literal("pending", "in_progress", "completed"),
});

export type ConversationTodo = typeof ConversationTodoSchema.Type;

const ConversationTodosSchema = Schema.Array(ConversationTodoSchema);

const EMPTY_TODOS: ReadonlyArray<ConversationTodo> = [];

export const todosFromConversationRow = (turn: { readonly todos: unknown } | undefined) =>
  Option.getOrElse(
    Schema.decodeUnknownOption(ConversationTodosSchema)(turn?.todos),
    () => EMPTY_TODOS,
  );
