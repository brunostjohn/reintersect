import { Schema } from "effect";

export class WaitlistInvalidRequest extends Schema.TaggedError<WaitlistInvalidRequest>()(
  "WaitlistInvalidRequest",
  { message: Schema.String },
) {}

export class WaitlistUnauthenticated extends Schema.TaggedError<WaitlistUnauthenticated>()(
  "WaitlistUnauthenticated",
  { message: Schema.String },
) {}

export class WaitlistNotFound extends Schema.TaggedError<WaitlistNotFound>()("WaitlistNotFound", {
  message: Schema.String,
}) {}

export class WaitlistNotApproved extends Schema.TaggedError<WaitlistNotApproved>()(
  "WaitlistNotApproved",
  { message: Schema.String },
) {}

export class InviteCodeTaken extends Schema.TaggedError<InviteCodeTaken>()("InviteCodeTaken", {
  message: Schema.String,
}) {}

export class InviteCodeMalformed extends Schema.TaggedError<InviteCodeMalformed>()(
  "InviteCodeMalformed",
  { message: Schema.String },
) {}

export class ReferralNoteNotAllowed extends Schema.TaggedError<ReferralNoteNotAllowed>()(
  "ReferralNoteNotAllowed",
  { message: Schema.String },
) {}

export class PublicEmailDomain extends Schema.TaggedError<PublicEmailDomain>()(
  "PublicEmailDomain",
  { message: Schema.String },
) {}

export class InvalidEmailDomain extends Schema.TaggedError<InvalidEmailDomain>()(
  "InvalidEmailDomain",
  { message: Schema.String },
) {}

export class DomainAlreadyApproved extends Schema.TaggedError<DomainAlreadyApproved>()(
  "DomainAlreadyApproved",
  { message: Schema.String },
) {}

export class ProspectsNotConfigured extends Schema.TaggedError<ProspectsNotConfigured>()(
  "ProspectsNotConfigured",
  { message: Schema.String },
) {}

export class ProspectCircleNotExternal extends Schema.TaggedError<ProspectCircleNotExternal>()(
  "ProspectCircleNotExternal",
  { message: Schema.String },
) {}

export class ProspectCircleConnected extends Schema.TaggedError<ProspectCircleConnected>()(
  "ProspectCircleConnected",
  { message: Schema.String },
) {}

export class ProspectEmailTaken extends Schema.TaggedError<ProspectEmailTaken>()(
  "ProspectEmailTaken",
  { message: Schema.String },
) {}

export const WaitlistOperatorError = Schema.Union(
  WaitlistInvalidRequest,
  WaitlistUnauthenticated,
  WaitlistNotFound,
  WaitlistNotApproved,
  InviteCodeTaken,
  InviteCodeMalformed,
  ReferralNoteNotAllowed,
  PublicEmailDomain,
  InvalidEmailDomain,
  DomainAlreadyApproved,
  ProspectsNotConfigured,
  ProspectCircleNotExternal,
  ProspectCircleConnected,
  ProspectEmailTaken,
);

export const WAITLIST_ERROR_CODES = {
  WaitlistInvalidRequest: "invalid_request",
  WaitlistUnauthenticated: "unauthenticated",
  WaitlistNotFound: "not_found",
  WaitlistNotApproved: "not_approved",
  InviteCodeTaken: "code_taken",
  InviteCodeMalformed: "invalid_code",
  ReferralNoteNotAllowed: "referral_note_not_allowed",
  PublicEmailDomain: "public_domain",
  InvalidEmailDomain: "invalid_domain",
  DomainAlreadyApproved: "already_approved",
  ProspectsNotConfigured: "not_configured",
  ProspectCircleNotExternal: "not_external",
  ProspectCircleConnected: "already_connected",
  ProspectEmailTaken: "email_taken",
} as const satisfies Record<(typeof WaitlistOperatorError.Type)["_tag"], string>;
