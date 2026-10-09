import { Schema } from "effect";

export * from "@reintersect/effect/types/passport";

export const PassportEligibilitySchema = Schema.Struct({ eligible: Schema.Boolean });

export type PassportEligibility = typeof PassportEligibilitySchema.Type;
