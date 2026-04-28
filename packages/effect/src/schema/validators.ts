import { isCuid } from "@paralleldrive/cuid2";
import { Schema } from "effect";

export const Cuid2Schema = Schema.String.pipe(
  Schema.filter((s) => isCuid(s), { message: () => "Invalid cuid2 ID" }),
);
