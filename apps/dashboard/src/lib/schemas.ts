import { Schema } from "effect";

export const TrimmedNonEmpty = Schema.String.pipe(
  Schema.filter((s) => s.trim().length >= 1, {
    message: () => "Must not be empty or whitespace only",
  }),
);
