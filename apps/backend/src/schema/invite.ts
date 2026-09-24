import { Schema } from "effect";

export const InviteSchema = Schema.Struct({
  inviterProfile: Schema.Option(Schema.String),
  orgProfile: Schema.Option(Schema.String),
  orgImageTransformedAt: Schema.NullOr(Schema.Number),
  inviterFirstName: Schema.String,
  inviterLastName: Schema.String,
  orgName: Schema.String,
  orgId: Schema.String,
  inviteId: Schema.String,
});
