import { Schema } from "effect";
import { PaginationFields } from "./cursor";

const EMAIL_SHAPE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/u;

export const EmailAddress = Schema.Trim.pipe(
  Schema.compose(Schema.Lowercase),
  Schema.maxLength(320),
  Schema.pattern(EMAIL_SHAPE),
);

const Search = Schema.Trim.pipe(Schema.maxLength(256));

const Note = Schema.String.pipe(Schema.maxLength(2000));

const MaxUses = Schema.NullOr(Schema.Int.pipe(Schema.between(1, 1_000_000)));

const ExpiresAt = Schema.NullOr(Schema.Date);

export const ListWaitlistRequest = Schema.Struct({
  status: Schema.optionalWith(Schema.Literal("waiting", "approved", "all"), {
    default: () => "waiting" as const,
  }),
  search: Schema.optional(Search),
  ...PaginationFields,
});

export type ListWaitlistRequest = typeof ListWaitlistRequest.Type;

export const LetSomeoneInRequest = Schema.Struct({
  email: EmailAddress,
  name: Schema.optional(Schema.Trim.pipe(Schema.nonEmptyString(), Schema.maxLength(200))),
  sendEmail: Schema.optionalWith(Schema.Boolean, { default: () => true }),
});

export type LetSomeoneInRequest = typeof LetSomeoneInRequest.Type;

export const EmptyRequest = Schema.Record({ key: Schema.String, value: Schema.Never });

export const EmailRequest = Schema.Struct({ email: EmailAddress });

export type EmailRequest = typeof EmailRequest.Type;

export const IdRequest = Schema.Struct({ id: Schema.NonEmptyString });

export type IdRequest = typeof IdRequest.Type;

export const ListInviteCodesRequest = Schema.Struct({
  kind: Schema.optionalWith(Schema.Literal("admin", "referral", "all"), {
    default: () => "admin" as const,
  }),
  includeInactive: Schema.optionalWith(Schema.Boolean, { default: () => false }),
  search: Schema.optional(Search),
  ...PaginationFields,
});

export type ListInviteCodesRequest = typeof ListInviteCodesRequest.Type;

export const CreateInviteCodeRequest = Schema.Struct({
  code: Schema.optional(Schema.String.pipe(Schema.maxLength(256))),
  maxUses: Schema.optionalWith(MaxUses, { default: () => 1 }),
  expiresAt: Schema.optionalWith(ExpiresAt, { default: () => null }),
  note: Schema.optional(Note),
});

export type CreateInviteCodeRequest = typeof CreateInviteCodeRequest.Type;

export const UpdateInviteCodeRequest = Schema.Struct({
  id: Schema.NonEmptyString,
  maxUses: Schema.optional(MaxUses),
  expiresAt: Schema.optional(ExpiresAt),
  note: Schema.optional(Schema.NullOr(Note)),
});

export type UpdateInviteCodeRequest = typeof UpdateInviteCodeRequest.Type;

export const ApproveDomainRequest = Schema.Struct({
  domain: Schema.String.pipe(Schema.maxLength(320)),
  note: Schema.optional(Note),
});

export type ApproveDomainRequest = typeof ApproveDomainRequest.Type;

const CircleSlug = Schema.Trim.pipe(Schema.nonEmptyString(), Schema.maxLength(256));

export const ListProspectCirclesRequest = Schema.Struct({
  status: Schema.optionalWith(Schema.Literal("open", "connected", "all"), {
    default: () => "open" as const,
  }),
  search: Schema.optional(Search),
  ...PaginationFields,
});

export type ListProspectCirclesRequest = typeof ListProspectCirclesRequest.Type;

export const LinkProspectCircleRequest = Schema.Struct({
  circle: CircleSlug,
  email: Schema.optional(EmailAddress),
  domain: Schema.optional(Schema.String.pipe(Schema.maxLength(320))),
  backfill: Schema.optionalWith(Schema.Literal("none", "days30", "all"), {
    default: () => "days30" as const,
  }),
});

export type LinkProspectCircleRequest = typeof LinkProspectCircleRequest.Type;

export const CircleRequest = Schema.Struct({ circle: CircleSlug });

export type CircleRequest = typeof CircleRequest.Type;
