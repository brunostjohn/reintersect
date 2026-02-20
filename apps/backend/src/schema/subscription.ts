import { Schema } from "effect";

export const SubscriptionSchema = Schema.Struct({
  id: Schema.String,
  plan: Schema.String,
  referenceId: Schema.String,
  stripeCustomerId: Schema.optional(Schema.Union(Schema.String, Schema.Null)),
  stripeSubscriptionId: Schema.optional(Schema.Union(Schema.String, Schema.Null)),
  status: Schema.optional(Schema.Union(Schema.String, Schema.Null)),
  periodStart: Schema.optional(Schema.Union(Schema.Date, Schema.Null)),
  periodEnd: Schema.optional(Schema.Union(Schema.Date, Schema.Null)),
  cancelAtPeriodEnd: Schema.optional(Schema.Union(Schema.Boolean, Schema.Null)),
  cancelAt: Schema.optional(Schema.Union(Schema.Date, Schema.Null)),
  canceledAt: Schema.optional(Schema.Union(Schema.Date, Schema.Null)),
  endedAt: Schema.optional(Schema.Union(Schema.Date, Schema.Null)),
  seats: Schema.optional(Schema.Union(Schema.Number, Schema.Null)),
  trialStart: Schema.optional(Schema.Union(Schema.Date, Schema.Null)),
  trialEnd: Schema.optional(Schema.Union(Schema.Date, Schema.Null)),
  createdAt: Schema.optional(Schema.Union(Schema.Date, Schema.Null)),
  updatedAt: Schema.optional(Schema.Union(Schema.Date, Schema.Null)),
});

export type Subscription = Schema.Schema.Type<typeof SubscriptionSchema>;
