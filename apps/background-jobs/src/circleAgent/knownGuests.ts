import type { CallRelationship, CallRelationshipPromise } from "@reintersect/effect/schema";
import { Array, DateTime, Option, pipe, Schema } from "effect";

const KNOWN_PROMISE_LIMIT = 2;

export const KnownGuestSchema = Schema.Struct({
  email: Schema.String,
  company: Schema.String,
  lastCall: Schema.NullOr(Schema.String),
  theyOwe: Schema.Array(Schema.String),
  weOwe: Schema.Array(Schema.String),
});

export type KnownGuest = typeof KnownGuestSchema.Type;

const promiseLine = ({ text, due, overdue }: CallRelationshipPromise) => {
  if (due === null) return text;

  return overdue ? `${text} (overdue, due ${due})` : `${text} (due ${due})`;
};

const promiseLines = (promises: ReadonlyArray<CallRelationshipPromise>) =>
  pipe(promises, Array.take(KNOWN_PROMISE_LIMIT), Array.map(promiseLine));

const dayOf = (at: number) => DateTime.formatIsoDateUtc(DateTime.unsafeMake(at));

export interface KnownGuestsOptions {
  readonly relationships: ReadonlyArray<CallRelationship>;
  readonly emails: ReadonlyArray<string>;
}

export const knownGuests = ({ relationships, emails }: KnownGuestsOptions) =>
  Array.filterMap(emails, (email) =>
    Array.findFirst(relationships, (relationship) =>
      pipe(
        Array.findFirst(relationship.contacts, (contact) => contact.email === email),
        Option.map(
          (contact): KnownGuest => ({
            email,
            company: relationship.name,
            lastCall: pipe(
              Option.fromNullable(contact.lastCall ?? relationship.lastCall),
              Option.map(({ at }) => dayOf(at)),
              Option.getOrNull,
            ),
            theyOwe: promiseLines(relationship.theirPromises),
            weOwe: promiseLines(relationship.ourPromises),
          }),
        ),
      ),
    ),
  );
