import type { CallEchoKind } from "@reintersect/effect/schema";
import { localDateFor } from "#memory/observedOn";

const COMMITMENT_OWNER_PREFIX = /^[^:\n]{1,80}:\s+/u;

const SHORT_DATE = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  timeZone: "UTC",
});

export const withoutCommitmentOwner = (text: string) =>
  text.replace(COMMITMENT_OWNER_PREFIX, "").trim();

export const shortLocalDate = (date: Date, timeZone: string | undefined) =>
  SHORT_DATE.format(new Date(`${localDateFor(date, timeZone)}T00:00:00.000Z`));

export interface PastCallCopyOptions {
  readonly minutes: number;
  readonly startedAt: Date;
  readonly timeZone: string | undefined;
}

export const pastCallCopy = ({ minutes, startedAt, timeZone }: PastCallCopyOptions) =>
  `You spent ${minutes} ${minutes === 1 ? "minute" : "minutes"} on this on ${shortLocalDate(startedAt, timeZone)}'s call`;

export interface EchoIdOptions {
  readonly callId: string;
  readonly kind: CallEchoKind;
  readonly sourceId: string;
}

export const echoIdFor = ({ callId, kind, sourceId }: EchoIdOptions) =>
  `${callId}_${kind}_${sourceId}`;

export interface MissingCopyOptions {
  readonly name: string;
  readonly relation: string;
  readonly object: string;
}

export const missingCopy = ({ name, object, relation }: MissingCopyOptions) =>
  `${name} ${relation} ${object} and isn't here`;

export interface GuestCallCopyOptions {
  readonly name: string;
  readonly headline: string;
  readonly startedAt: Date;
  readonly timeZone: string | undefined;
}

export const guestCallCopy = ({ headline, name, startedAt, timeZone }: GuestCallCopyOptions) =>
  `Last call with ${name} · ${shortLocalDate(startedAt, timeZone)}: ${headline}`;

export interface FigureCopyOptions {
  readonly who: string;
  readonly value: string;
}

export const figureCopy = ({ who, value }: FigureCopyOptions) => `${who} quoted ${value}`;

const WE_TOLD = /^We told /u;

export const consistencyCopy = (toldText: string) => toldText.replace(WE_TOLD, "You told ");
