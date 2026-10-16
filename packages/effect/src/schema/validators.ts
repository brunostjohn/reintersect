import { isCuid } from "@paralleldrive/cuid2";
import { isUlid } from "@reintersect/database/ulid";
import { Schema } from "effect";

export const Cuid2Schema = Schema.String.pipe(
  Schema.filter((s) => isCuid(s), { message: () => "Invalid cuid2 ID" }),
);

export const BetterAuthDefaultIdSchema = Schema.String.pipe(
  Schema.pattern(/^[A-Za-z0-9]{32}$/u, { message: () => "Invalid Better Auth ID" }),
);

export const UlidSchema = Schema.String.pipe(
  Schema.filter((s) => isUlid(s), { message: () => "Invalid ULID" }),
);
