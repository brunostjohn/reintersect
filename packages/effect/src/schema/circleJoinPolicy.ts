import { Schema } from "effect";

export const CircleJoinPolicySchema = Schema.Literal("open", "default", "everyone");

export type CircleJoinPolicy = typeof CircleJoinPolicySchema.Type;

export const SettableCircleJoinPolicySchema = Schema.Literal("open", "default");

export type SettableCircleJoinPolicy = typeof SettableCircleJoinPolicySchema.Type;

export const isEveryoneCircle = ({ joinPolicy }: { readonly joinPolicy?: CircleJoinPolicy }) =>
  joinPolicy === "everyone";
