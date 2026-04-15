import { isCuid } from "@paralleldrive/cuid2";
import { Schema } from "effect";

export const Cuid2 = Schema.String.pipe(
  Schema.filter((s) => isCuid(s), { message: () => "Invalid cuid2 ID" }),
);
