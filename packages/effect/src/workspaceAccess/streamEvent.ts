import { Schema } from "effect";

export const WorkspaceAccessVia = Schema.Literal(
  "retool",
  "invite_code",
  "referral",
  "connect",
  "public_link",
  "email_domain",
  "open_signup",
  "grandfathered",
  "legacy",
);

export type WorkspaceAccessVia = typeof WorkspaceAccessVia.Type;

export const WaitlistEvent = Schema.Union(
  Schema.TaggedStruct("joined", { via: Schema.Literal("landing", "app") }),
  Schema.TaggedStruct("account_created", {}),
  Schema.TaggedStruct("approved", {
    via: WorkspaceAccessVia,
    code: Schema.optional(Schema.String),
    referringWorkspaceName: Schema.optional(Schema.String),
    approvedBy: Schema.optional(Schema.String),
  }),
  Schema.TaggedStruct("youre_in_sent", {}),
  Schema.TaggedStruct("workspace_created", { organizationId: Schema.String }),
);

export type WaitlistEvent = typeof WaitlistEvent.Type;

export const WaitlistStreamEvent = Schema.Struct({
  waitlistId: Schema.String,
  event: WaitlistEvent,
});

export type WaitlistStreamEvent = typeof WaitlistStreamEvent.Type;
