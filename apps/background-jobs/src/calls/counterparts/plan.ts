import type {
  CounterpartGuest,
  CounterpartPlan,
  PlannedContact,
  PlannedCounterpart,
} from "./types";
import { normalizeEntityName } from "@reintersect/agent-memory";
import { Array, HashMap, HashSet, Option, pipe, String } from "effect";
import { companyEmailDomain } from "#calls/emailDomain";

const SECOND_LEVEL_LABELS: ReadonlyArray<string> = ["ac", "co", "com", "edu", "gov", "net", "org"];

const COUNTRY_CODE_LENGTH = 2;

const MIN_MATCHING_LABEL_LENGTH = 3;

const NAME_SEPARATOR = /[._+\-\s]+/u;

const NOT_ALPHANUMERIC = /[^\p{L}\p{N}]+/gu;

const UNNAMED_GUEST = "Guest";

const titleCase = (words: ReadonlyArray<string>) =>
  pipe(words, Array.filter(String.isNonEmpty), Array.map(String.capitalize), Array.join(" "));

const compact = (value: string) => value.toLowerCase().replace(NOT_ALPHANUMERIC, "");

export const normalizedEmail = (email: string) => email.trim().toLowerCase();

export const emailDomainOf = (email: string) =>
  pipe(
    String.split(normalizedEmail(email), "@"),
    Option.liftPredicate((parts) => parts.length === 2),
    Option.map(Array.lastNonEmpty),
    Option.filter((domain) => domain.includes(".")),
  );

export const isOwnDomain = (domain: string, ownDomain: string | null) =>
  ownDomain !== null && (domain === ownDomain || domain.endsWith(`.${ownDomain}`));

export const domainLabel = (domain: string) => {
  const parts = String.split(domain, ".");
  const secondLevel = pipe(
    Array.get(parts, parts.length - 2),
    Option.exists((label) => Array.contains(SECOND_LEVEL_LABELS, label)),
  );
  const countryCode = Array.lastNonEmpty(parts).length === COUNTRY_CODE_LENGTH;
  const offset = parts.length >= 3 && secondLevel && countryCode ? 3 : 2;

  return pipe(
    Array.get(parts, parts.length - offset),
    Option.getOrElse(() => domain),
  );
};

export const domainDisplayName = (domain: string) =>
  titleCase(String.split(domainLabel(domain), NAME_SEPARATOR));

export const domainMatchesName = (domain: string, normalizedName: string) => {
  const label = compact(domainLabel(domain));
  const name = compact(normalizedName);

  return (
    label.length >= MIN_MATCHING_LABEL_LENGTH &&
    name.length > 0 &&
    (name.startsWith(label) || label.startsWith(name))
  );
};

const summaryCounterpart = (summaryName: string | null) =>
  pipe(
    Option.fromNullable(summaryName),
    Option.map(String.trim),
    Option.filter(String.isNonEmpty),
    Option.map((name) => ({ name, normalizedName: normalizeEntityName(name) })),
    Option.filter(({ normalizedName }) => normalizedName.length > 0),
  );

const contactName = (guest: CounterpartGuest, email: string) =>
  pipe(
    Option.fromNullable(guest.name),
    Option.map(String.trim),
    Option.filter((name) => String.isNonEmpty(name) && name !== UNNAMED_GUEST),
    Option.getOrElse(() =>
      titleCase(String.split(Array.headNonEmpty(String.split(email, "@")), NAME_SEPARATOR)),
    ),
  );

export interface PlanCounterpartsOptions {
  readonly guests: ReadonlyArray<CounterpartGuest>;
  readonly ownDomain: string | null;
  readonly summaryName: string | null;
}

export const planCounterparts = ({ guests, ownDomain, summaryName }: PlanCounterpartsOptions) => {
  const own = ownDomain === null ? null : normalizedEmail(ownDomain);
  const [external, internal] = pipe(
    guests,
    Array.filterMap((guest) =>
      pipe(
        Option.fromNullable(guest.email),
        Option.map(normalizedEmail),
        Option.filter((email) => Option.isSome(emailDomainOf(email))),
        Option.map((email) => ({ email, guest })),
      ),
    ),
    Array.partition(({ email }) =>
      Option.exists(emailDomainOf(email), (domain) => isOwnDomain(domain, own)),
    ),
  );
  const domains = pipe(
    external,
    Array.filterMap(({ email }) => companyEmailDomain(email)),
    Array.dedupe,
  );
  const named = summaryCounterpart(summaryName);
  const namedDomain = Option.flatMap(named, ({ normalizedName }) =>
    domains.length === 1
      ? Array.head(domains)
      : Array.findFirst(domains, (domain) => domainMatchesName(domain, normalizedName)),
  );
  const fromDomains = pipe(
    domains,
    Array.filter((domain) => !Option.contains(namedDomain, domain)),
    Array.map((domain): PlannedCounterpart => {
      const name = domainDisplayName(domain);

      return { domain, name, named: false, normalizedName: normalizeEntityName(name) };
    }),
    Array.filter(({ normalizedName }) => normalizedName.length > 0),
  );
  const fromSummary = Option.map(
    named,
    (counterpart): PlannedCounterpart => ({
      ...counterpart,
      domain: Option.getOrNull(namedDomain),
      named: true,
    }),
  );
  const counterparts = Array.dedupeWith(
    [...Option.toArray(fromSummary), ...fromDomains],
    (left, right) => left.normalizedName === right.normalizedName,
  );
  const keyByDomain = HashMap.fromIterable(
    Array.filterMap(
      [...Option.toArray(fromSummary), ...fromDomains],
      ({ domain, normalizedName }) =>
        Option.map(Option.fromNullable(domain), (value) => [value, normalizedName] as const),
    ),
  );
  const primaryKey = pipe(
    Option.map(named, ({ normalizedName }) => normalizedName),
    Option.orElse(() =>
      counterparts.length === 1
        ? Option.map(Array.head(counterparts), ({ normalizedName }) => normalizedName)
        : Option.none(),
    ),
  );
  const contacts = pipe(
    external,
    Array.map(
      ({ email, guest }): PlannedContact => ({
        counterpartKey: pipe(
          companyEmailDomain(email),
          Option.flatMap((domain) => HashMap.get(keyByDomain, domain)),
          Option.orElse(() => primaryKey),
        ),
        email,
        name: contactName(guest, email),
        participantId: guest.participantId,
      }),
    ),
    Array.dedupeWith((left, right) => left.email === right.email),
  );

  return {
    contacts,
    counterparts,
    internalParticipantIds: HashSet.fromIterable(
      Array.map(internal, ({ guest }) => guest.participantId),
    ),
    primaryKey,
  } satisfies CounterpartPlan;
};
