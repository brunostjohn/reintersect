import type { CallRelationship } from "@reintersect/effect/schema";
import { PrismaService } from "@reintersect/database";
import { CALL_RELATIONSHIP_EMAILS_MAX } from "@reintersect/effect/schema";
import { Array, Clock, DateTime, Effect, Option, pipe } from "effect";
import { normalizedEmail } from "#calls/counterparts/plan";
import { countedCallsWhere } from "#calls/counterparts/registry";
import { counterpartEntityNames, loadDebriefCounterparts } from "#calls/debrief/counterpartReads";
import {
  contactLastCall,
  contactMembers,
  historyCallIds,
  loadContactHistory,
  RELATIONSHIP_CALL_SELECT,
  relationshipCall,
} from "./history";
import { loadOpenPromises, relationshipPromises } from "./promises";

const EMAIL_SEPARATOR = "@";

type RelationshipCounterpart = Effect.Effect.Success<
  ReturnType<typeof loadDebriefCounterparts>
>[number];

interface RelationshipContact {
  readonly email: string;
  readonly name: string;
}

export const relationshipEmails = (emails: ReadonlyArray<string>) =>
  pipe(
    emails,
    Array.map(normalizedEmail),
    Array.filter((email) => email.includes(EMAIL_SEPARATOR)),
    Array.dedupe,
    Array.take(CALL_RELATIONSHIP_EMAILS_MAX),
  );

interface GuestContactsOptions {
  readonly teamId: string;
  readonly emails: ReadonlyArray<string>;
}

const loadGuestContacts = Effect.fn("calls.relationship.guestContacts")(function* ({
  teamId,
  emails,
}: GuestContactsOptions) {
  const db = yield* PrismaService;

  if (emails.length === 0) return [];

  return yield* db.callCounterpartContact.findMany({
    where: { teamId, email: { in: [...emails] } },
    select: { email: true, name: true, counterpart: { select: { normalizedName: true } } },
  });
});

type GuestContact = Effect.Effect.Success<ReturnType<typeof loadGuestContacts>>[number];

const contactsOf = (counterpart: RelationshipCounterpart, guests: ReadonlyArray<GuestContact>) =>
  pipe(
    [
      ...Array.filter(
        guests,
        (guest) => guest.counterpart?.normalizedName === counterpart.normalizedName,
      ),
      ...counterpart.contacts,
    ],
    Array.map(({ email, name }): RelationshipContact => ({ email: normalizedEmail(email), name })),
    Array.dedupeWith((left, right) => left.email === right.email),
  );

interface CounterpartRelationshipOptions {
  readonly organizationId: string;
  readonly teamId: string;
  readonly counterpart: RelationshipCounterpart;
  readonly contacts: ReadonlyArray<RelationshipContact>;
  readonly excludeCallId: string | null;
  readonly now: Date;
}

const counterpartRelationship = Effect.fn("calls.relationship.counterpart")(function* ({
  organizationId,
  teamId,
  counterpart,
  contacts,
  excludeCallId,
  now,
}: CounterpartRelationshipOptions) {
  const db = yield* PrismaService;

  const emails = Array.map(contacts, ({ email }) => email);
  const counted = {
    ...countedCallsWhere({ emails, names: [counterpart.name], teamId }),
    ...(excludeCallId === null ? {} : { id: { not: excludeCallId } }),
  };
  const callCount = yield* db.call.count({ where: counted });
  const lastCall = yield* db.call.findFirst({
    where: counted,
    orderBy: [{ startedAt: { sort: "desc", nulls: "last" } }, { id: "desc" }],
    select: RELATIONSHIP_CALL_SELECT,
  });
  const histories = yield* loadContactHistory({ teamId, emails, excludeCallId });
  const promises = yield* loadOpenPromises({
    organizationId,
    teamId,
    names: counterpartEntityNames({
      counterparts: [counterpart],
      summaryCounterpart: null,
      guestNames: [],
    }),
    callIds: historyCallIds(histories),
    now,
  });
  const today = DateTime.formatIsoDateUtc(DateTime.unsafeMake(now));

  return {
    key: counterpart.normalizedName,
    name: counterpart.name,
    callCount,
    lastCall: Option.getOrNull(Option.flatMap(Option.fromNullable(lastCall), relationshipCall)),
    theirPromises: relationshipPromises({
      rows: promises.theirs,
      today,
      company: counterpart.name,
    }),
    ourPromises: relationshipPromises({ rows: promises.ours, today, company: null }),
    contacts: Array.map(histories, ({ email, calls }) => ({
      email,
      name: pipe(
        Array.findFirst(contacts, (contact) => contact.email === email),
        Option.map(({ name }) => name),
        Option.getOrElse(() => email),
      ),
      lastCall: contactLastCall(calls),
      members: contactMembers(calls),
    })),
  } satisfies CallRelationship;
});

export interface LoadCircleRelationshipsOptions {
  readonly organizationId: string;
  readonly teamId: string;
  readonly emails: ReadonlyArray<string>;
  readonly counterpartName?: string | null;
  readonly excludeCallId?: string | null;
}

export const loadCircleRelationships = Effect.fn("calls.relationship.snapshot")(function* ({
  organizationId,
  teamId,
  emails,
  counterpartName = null,
  excludeCallId = null,
}: LoadCircleRelationshipsOptions) {
  const guestEmails = relationshipEmails(emails);

  if (guestEmails.length === 0 && counterpartName === null) return Array.empty<CallRelationship>();

  const now = new Date(yield* Clock.currentTimeMillis);
  const counterparts = yield* loadDebriefCounterparts({
    teamId,
    guestEmails,
    summaryCounterpart: counterpartName,
  });
  const guests = yield* loadGuestContacts({ teamId, emails: guestEmails });

  yield* Effect.annotateCurrentSpan({
    "calls.relationship.emails": guestEmails.length,
    "calls.relationship.counterparts": counterparts.length,
  });

  return yield* Effect.forEach(
    counterparts,
    (counterpart) =>
      counterpartRelationship({
        organizationId,
        teamId,
        counterpart,
        contacts: contactsOf(counterpart, guests),
        excludeCallId,
        now,
      }),
    { concurrency: 1 },
  );
});
