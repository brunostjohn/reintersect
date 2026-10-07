import { Schema } from "effect";

export const MutexStateSchema = Schema.Union(
  Schema.Struct({
    status: Schema.Literal("locked"),
    acquisitionId: Schema.String,
    unlockId: Schema.String,
    leaseUntil: Schema.Number,
  }),
  Schema.Struct({
    status: Schema.Literal("unlocked"),
    acquisitionId: Schema.Null,
    unlockId: Schema.Null,
    leaseUntil: Schema.Null,
  }),
);
export type MutexState = Schema.Schema.Type<typeof MutexStateSchema>;
export type MutexLease = Omit<Extract<MutexState, { readonly status: "locked" }>, "status">;

export const MutexBreakOutcomeSchema = Schema.Literal("broken", "held", "unlocked");
export type MutexBreakOutcome = Schema.Schema.Type<typeof MutexBreakOutcomeSchema>;

export const MutexEventSchema = Schema.Struct({
  type: Schema.Literal("acquire", "renew", "pass", "release"),
  operationId: Schema.String,
  accepted: Schema.Boolean,
  reason: Schema.String,
  state: MutexStateSchema,
});
export type MutexEvent = Schema.Schema.Type<typeof MutexEventSchema>;

export const MutexTransitionResultSchema = Schema.Struct({
  accepted: Schema.Boolean,
  reason: Schema.String,
  operationId: Schema.String,
  now: Schema.Number,
  state: MutexStateSchema,
});
export type MutexTransitionResult = Schema.Schema.Type<typeof MutexTransitionResultSchema>;

export interface MutexTransitionOptions {
  readonly action: "acquire" | "break" | "break-held" | "renew" | "pass" | "release" | "probe";
  readonly acquisitionId?: string;
  readonly nextUnlockId?: string;
  readonly heldLease?: MutexLease;
}
