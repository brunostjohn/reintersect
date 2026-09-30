import type {
  CallRelationship,
  CallRelationshipPromise,
  CallRelationships,
  DoorwayRelationship,
  GuestCard,
  GuestTalk,
  ScheduleGuestLine,
} from "./types";
import { m } from "@reintersect/copy/messages";
import { Array, Option, Order, pipe } from "effect";

const GUEST_CARD_TALK_LIMIT = 2;

const GUEST_CARD_PROMISE_LIMIT = 2;

const LINE_SEPARATOR = " · ";

const WHITESPACE = /\s+/u;

const SHORT_DATE = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" });

const DUE_DATE = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  timeZone: "UTC",
});

export const shortDate = (at: number) => SHORT_DATE.format(at);

const dueDate = (due: string) => DUE_DATE.format(Date.parse(`${due}T00:00:00Z`));

export const promiseMeta = ({ due, overdue }: CallRelationshipPromise) => {
  if (overdue) return m.calls_relationships_overdue();

  return due === null ? null : dueDate(due);
};

export const firstName = (name: string) =>
  pipe(
    name.trim().split(WHITESPACE),
    Array.head,
    Option.getOrElse(() => name.trim()),
  );

const normalizedEmail = (email: string) => email.trim().toLowerCase();

const contactFor = (relationships: readonly CallRelationship[], email: string) =>
  Array.findFirst(relationships, (relationship) =>
    pipe(
      Array.findFirst(relationship.contacts, (contact) => contact.email === email),
      Option.map((contact) => ({ relationship, contact })),
    ),
  );

export const scheduleGuestLines = (
  relationships: readonly CallRelationship[],
  emails: readonly string[],
) =>
  Array.filterMap(emails, (email) =>
    pipe(
      contactFor(relationships, normalizedEmail(email)),
      Option.map(
        ({ relationship, contact }): ScheduleGuestLine => ({
          email,
          name: contact.name,
          lastSpokeAt: (contact.lastCall ?? relationship.lastCall)?.at ?? null,
          promise: Option.getOrNull(Array.head(relationship.theirPromises)),
        }),
      ),
      Option.filter(({ lastSpokeAt, promise }) => lastSpokeAt !== null || promise !== null),
    ),
  );

const owedText = (promise: CallRelationshipPromise) =>
  promise.overdue ? m.calls_relationships_overdue_promise({ promise: promise.text }) : promise.text;

export const scheduleLineText = ({ lastSpokeAt, promise }: ScheduleGuestLine) =>
  Array.join(
    [
      ...(lastSpokeAt === null
        ? []
        : [m.calls_relationships_last_spoke({ date: shortDate(lastSpokeAt) })]),
      ...(promise === null ? [] : [owedText(promise)]),
    ],
    LINE_SEPARATOR,
  );

export const doorwayRelationship = (relationships: readonly CallRelationship[]) =>
  pipe(
    Array.findFirst(
      relationships,
      ({ lastCall, theirPromises, ourPromises }) =>
        lastCall !== null || theirPromises.length > 0 || ourPromises.length > 0,
    ),
    Option.map(
      (relationship): DoorwayRelationship => ({
        name: relationship.name,
        lastCall: relationship.lastCall,
        theirs: Option.getOrNull(Array.head(relationship.theirPromises)),
        ours: Option.getOrNull(Array.head(relationship.ourPromises)),
      }),
    ),
  );

export const doorwayLineCount = ({ lastCall, theirs, ours }: DoorwayRelationship) =>
  Array.filter([lastCall, theirs, ours], (line) => line !== null).length;

const YOU_FIRST = Order.mapInput(Order.reverse(Order.boolean), ({ you }: GuestTalk) => you);

const guestCardHasContent = ({ talks, lastCall, theirs, ours }: GuestCard) =>
  talks.length > 0 || lastCall !== null || theirs.length > 0 || ours.length > 0;

export interface GuestCardOptions {
  readonly relationships: CallRelationships | undefined;
  readonly identity: string;
  readonly viewerMemberId: string | null;
}

export const guestCard = ({ relationships, identity, viewerMemberId }: GuestCardOptions) =>
  pipe(
    Option.fromNullable(relationships),
    Option.flatMap(({ relationships: known, guests }) =>
      pipe(
        Array.findFirst(guests, (guest) => guest.identity === identity),
        Option.flatMap(({ email }) => contactFor(known, email)),
      ),
    ),
    Option.map(
      ({ relationship, contact }): GuestCard => ({
        name: contact.name,
        company: relationship.name,
        talks: pipe(
          contact.members,
          Array.map(
            (member): GuestTalk => ({
              memberId: member.memberId,
              name: member.name,
              count: member.callCount,
              you: member.memberId === viewerMemberId,
            }),
          ),
          Array.sort(YOU_FIRST),
          Array.take(GUEST_CARD_TALK_LIMIT),
        ),
        lastCall: contact.lastCall,
        theirs: Array.take(relationship.theirPromises, GUEST_CARD_PROMISE_LIMIT),
        ours: Array.take(relationship.ourPromises, GUEST_CARD_PROMISE_LIMIT),
      }),
    ),
    Option.filter(guestCardHasContent),
  );

export const talkText = ({ name: memberName, count, you }: GuestTalk, guestName: string) => {
  const name = firstName(guestName);
  const member = firstName(memberName);

  if (you) {
    return count === 1
      ? m.calls_relationships_you_talked_once({ name })
      : m.calls_relationships_you_talked({ name, count });
  }

  return count === 1
    ? m.calls_relationships_member_talked_once({ member, name })
    : m.calls_relationships_member_talked({ member, name, count });
};
