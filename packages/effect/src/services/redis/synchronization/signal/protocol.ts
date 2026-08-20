import { Schema } from "effect";

export const SignalEventSchema = Schema.Union(
  Schema.Struct({
    type: Schema.Literal("signal"),
    operationId: Schema.String,
    generation: Schema.String,
    deadline: Schema.Number,
  }),
  Schema.Struct({
    type: Schema.Literal("ack"),
    operationId: Schema.String,
    generation: Schema.String,
    receiverId: Schema.String,
  }),
  Schema.Struct({
    type: Schema.Literal("complete"),
    operationId: Schema.String,
    generation: Schema.String,
  }),
);
export type SignalEvent = Schema.Schema.Type<typeof SignalEventSchema>;

export const SignalTransitionResultSchema = Schema.Struct({
  status: Schema.Literal("created", "existing", "missing", "acked", "already-acked", "completed"),
  operationId: Schema.String,
  generation: Schema.String,
  deadline: Schema.Number,
  now: Schema.Number,
  acknowledged: Schema.Boolean,
  completed: Schema.Boolean,
});
export type SignalTransitionResult = Schema.Schema.Type<typeof SignalTransitionResultSchema>;
