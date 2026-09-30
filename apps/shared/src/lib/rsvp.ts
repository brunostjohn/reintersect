import { m } from "@reintersect/copy/messages";
import { Array, Option } from "effect";

export const RSVP_CHOICES = ["going", "maybe", "declined"] as const;

export type RsvpChoice = (typeof RSVP_CHOICES)[number];

export type RsvpClosedReason = "live" | "ended" | "cancelled";

export type RsvpCallStatus = "scheduled" | RsvpClosedReason;

export const RSVP_CHOICE_PARAM = "choice";

export interface RsvpImage {
  readonly src: string | null;
  readonly srcset: string | undefined;
}

export interface RsvpLogo extends RsvpImage {
  readonly initial: string;
  readonly color: string;
}

export interface RsvpInviter extends RsvpImage {
  readonly id: string;
  readonly name: string;
  readonly initials: string;
}

export interface RsvpInvite {
  readonly title: string;
  readonly workspaceName: string;
  readonly logo: RsvpLogo;
  readonly inviter: RsvpInviter;
  readonly scheduledFor: number | null;
  readonly answer: RsvpChoice | null;
  readonly closed: RsvpClosedReason | null;
}

export interface RsvpCalendarLinks {
  readonly ics: string;
  readonly google: string;
}

export interface RsvpActionResult {
  readonly answer: RsvpChoice | null;
  readonly closed: RsvpClosedReason | null;
  readonly failed: boolean;
}

interface RsvpTitleSource {
  readonly title: string | null;
  readonly workspaceName: string;
}

export const rsvpTitle = ({ title, workspaceName }: RsvpTitleSource) =>
  title?.trim() || m.calls_recap_guest_call_with({ workspace: workspaceName });

export const isRsvpChoice = (value: unknown): value is RsvpChoice =>
  Array.some(RSVP_CHOICES, (choice) => choice === value);

export const rsvpChoiceFrom = (value: unknown) => Option.liftPredicate(value, isRsvpChoice);

interface RsvpClosedReasonOptions {
  readonly status: RsvpCallStatus;
  readonly closed: boolean;
}

export const rsvpClosedReason = ({ status, closed }: RsvpClosedReasonOptions) => {
  if (status !== "scheduled") return Option.some(status);

  return closed ? Option.some<RsvpClosedReason>("cancelled") : Option.none();
};

export interface RsvpOneClickOptions {
  readonly url: URL;
  readonly open: boolean;
  readonly submit: (choice: RsvpChoice) => void;
  readonly strip: (url: URL) => void;
}

export const answerFromLink = ({ url, open, submit, strip }: RsvpOneClickOptions) => {
  if (!url.searchParams.has(RSVP_CHOICE_PARAM)) return;

  const choice = rsvpChoiceFrom(url.searchParams.get(RSVP_CHOICE_PARAM));
  const stripped = new URL(url);

  stripped.searchParams.delete(RSVP_CHOICE_PARAM);
  strip(stripped);

  if (open && Option.isSome(choice)) submit(choice.value);
};
