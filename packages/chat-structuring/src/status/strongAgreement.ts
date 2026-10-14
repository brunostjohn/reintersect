import { Duration } from "effect";

export const STRONG_PROPOSAL_MIN = 0.5;

export const AGREEMENT_HOLD = Duration.minutes(10);

export interface AgreementHeldOptions {
  readonly agreedAt: number | null | undefined;
  readonly now: number;
}

export const agreementHeld = ({ agreedAt, now }: AgreementHeldOptions) =>
  agreedAt !== null &&
  agreedAt !== undefined &&
  now - agreedAt >= Duration.toMillis(AGREEMENT_HOLD);

export interface StrongAgreementOptions extends AgreementHeldOptions {
  readonly score: number | null | undefined;
}

export const isStrongAgreement = ({ score, ...held }: StrongAgreementOptions) =>
  score !== null && score !== undefined && score >= STRONG_PROPOSAL_MIN && agreementHeld(held);
