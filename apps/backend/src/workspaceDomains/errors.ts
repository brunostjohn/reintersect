import { Schema } from "effect";

export const DomainClaimBlockReason = Schema.Literal("invalid", "public", "unclaimed");

export class DomainNotClaimable extends Schema.TaggedError<DomainNotClaimable>()(
  "DomainNotClaimable",
  {
    message: Schema.String,
    domain: Schema.String,
    reason: DomainClaimBlockReason,
  },
) {}

export class DomainAlreadyClaimed extends Schema.TaggedError<DomainAlreadyClaimed>()(
  "DomainAlreadyClaimed",
  {
    message: Schema.String,
    domain: Schema.String,
  },
) {}

export class DomainMismatch extends Schema.TaggedError<DomainMismatch>()("DomainMismatch", {
  message: Schema.String,
  domain: Schema.String,
}) {}

export class NotWorkspaceOwner extends Schema.TaggedError<NotWorkspaceOwner>()(
  "NotWorkspaceOwner",
  {
    message: Schema.String,
  },
) {}

export class DomainJoinUnavailable extends Schema.TaggedError<DomainJoinUnavailable>()(
  "DomainJoinUnavailable",
  {
    message: Schema.String,
    organizationId: Schema.String,
  },
) {}
