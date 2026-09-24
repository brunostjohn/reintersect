import { Schema } from "effect";

export const OPERATOR_NOTE_FIELDS = {
  note: Schema.optional(
    Schema.String.annotations({
      title: "note",
      description: "Optional operator note echoed in the worker log",
    }),
  ),
};
