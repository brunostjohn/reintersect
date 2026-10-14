import type { FeedContext, OrgPeople, PersonName, Pseudonymiser } from "./types.ts";
import { createHmac } from "node:crypto";
import { Array, Option, Order, Predicate, pipe, Record } from "effect";

const KEY_HEX_LENGTH = 32;

const MIN_NAME_LENGTH = 2;

const MIN_NAME_TOKEN_LENGTH = 3;

const UNKNOWN_PERSON = "Someone";

const EMAIL_PLACEHOLDER = "[email]";

const WORD_CHARACTER = "[\\p{L}\\p{N}_]";

const EMAIL = /[\p{L}\p{N}._%+-]+@[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)+/gu;

const URL_QUERY_AND_FRAGMENT = /(https?:\/\/[^\s?#<>"'\]]+)[?#][^\s<>"'\]]*/giu;

export const keyedHash = (secret: string, value: string) =>
  createHmac("sha256", secret).update(value).digest("hex").slice(0, KEY_HEX_LENGTH);

export const workspaceKey = (secret: string, organizationId: string) =>
  keyedHash(secret, `workspace:${organizationId}`);

export interface PersonKeyOptions {
  readonly secret: string;
  readonly organizationId: string;
  readonly id: string;
}

export const personKey = ({ secret, organizationId, id }: PersonKeyOptions) =>
  keyedHash(secret, `person:${organizationId}:${id}`);

export interface PlaceholderOptions {
  readonly secret: string;
  readonly window: string;
  readonly memberIds: ReadonlyArray<string>;
}

export const placeholderTable = ({ secret, window, memberIds }: PlaceholderOptions) =>
  new Map(
    Array.map(
      Array.sortWith(
        Array.dedupe(memberIds),
        (id) => keyedHash(secret, `placeholder:${window}:${id}`),
        Order.string,
      ),
      (id, index) => [id, `Person ${index + 1}`] as const,
    ),
  );

export const nameVariants = (names: ReadonlyArray<string>) =>
  Array.dedupe(
    Array.filter(
      [
        ...Array.map(names, (name) => name.trim()),
        ...Array.filter(
          Array.flatMap(names, (name) => name.trim().split(/\s+/u)),
          (token) => token.length >= MIN_NAME_TOKEN_LENGTH,
        ),
      ],
      (variant) => variant.length >= MIN_NAME_LENGTH,
    ),
  );

const escapePattern = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");

export const nameIndex = (names: ReadonlyArray<PersonName>) => {
  const variants = pipe(
    names,
    Array.map(({ memberId, variant }) => ({ memberId, folded: variant.toLowerCase() })),
    Array.dedupeWith((left, right) => left.folded === right.folded),
    Array.sortWith(({ folded }) => -folded.length, Order.number),
  );
  const alternation = Array.join(
    Array.map(variants, ({ folded }) => escapePattern(folded)),
    "|",
  );

  return {
    owners: new Map(Array.map(variants, ({ folded, memberId }) => [folded, memberId] as const)),
    pattern: Option.liftPredicate(
      new RegExp(`(?<!${WORD_CHARACTER})(?:${alternation})(?!${WORD_CHARACTER})`, "giu"),
      () => Array.isNonEmptyReadonlyArray(variants),
    ),
  };
};

export type NameIndex = ReturnType<typeof nameIndex>;

export const idPattern = (ids: ReadonlyArray<string>) =>
  Option.liftPredicate(
    new RegExp(
      `(?<!${WORD_CHARACTER})(?:${Array.join(Array.map(Array.dedupe(ids), escapePattern), "|")})(?!${WORD_CHARACTER})`,
      "gu",
    ),
    () => Array.isNonEmptyReadonlyArray(ids),
  );

export interface ScrubTextOptions {
  readonly index: NameIndex;
  readonly placeholders: ReadonlyMap<string, string>;
  readonly text: string;
}

export const scrubSecrets = (text: string) =>
  text.replace(EMAIL, EMAIL_PLACEHOLDER).replace(URL_QUERY_AND_FRAGMENT, "$1");

export const scrubText = ({ index, placeholders, text }: ScrubTextOptions) => {
  const withoutSecrets = scrubSecrets(text);

  return Option.match(index.pattern, {
    onNone: () => withoutSecrets,
    onSome: (pattern) =>
      withoutSecrets.replace(pattern, (match) =>
        pipe(
          Option.fromNullable(index.owners.get(match.toLowerCase())),
          Option.flatMapNullable((memberId) => placeholders.get(memberId)),
          Option.getOrElse(() => UNKNOWN_PERSON),
        ),
      ),
  });
};

export interface ScrubJsonOptions {
  readonly value: unknown;
  readonly text: (text: string) => string;
  readonly person: (id: string) => Option.Option<string>;
}

export const scrubJson = ({ value, text, person }: ScrubJsonOptions): unknown => {
  if (Predicate.isString(value)) return Option.getOrElse(person(value), () => text(value));
  if (Array.isArray(value))
    return Array.map(value, (item) => scrubJson({ value: item, text, person }));
  if (Predicate.isRecord(value)) {
    return Record.fromEntries(
      Array.map(
        Record.toEntries(value),
        ([key, item]) =>
          [
            Option.getOrElse(person(key), () => key),
            scrubJson({ value: item, text, person }),
          ] as const,
      ),
    );
  }

  return value;
};

export interface PseudonymiserOptions {
  readonly secret: string;
  readonly people: OrgPeople;
  readonly windows: ReadonlyArray<string>;
}

export const makePseudonymiser = ({ secret, people, windows }: PseudonymiserOptions) => {
  const index = nameIndex(people.names);
  const known = new Set([...people.memberIds, ...people.memberOfActor.keys()]);
  const tables = new Map(
    Array.map(
      Array.dedupe(windows),
      (window) =>
        [window, placeholderTable({ secret, window, memberIds: people.memberIds })] as const,
    ),
  );
  const placeholdersFor = (window: string) =>
    tables.get(window) ?? placeholderTable({ secret, window, memberIds: people.memberIds });
  const person = (id: string) =>
    personKey({
      secret,
      organizationId: people.organizationId,
      id: people.memberOfActor.get(id) ?? id,
    });
  const ids = idPattern([...known]);
  const text = (window: string, value: string) =>
    scrubText({
      index,
      placeholders: placeholdersFor(window),
      text: Option.match(ids, {
        onNone: () => value,
        onSome: (pattern) => value.replace(pattern, person),
      }),
    });

  return {
    person,
    text,
    json: (window: string, value: unknown) =>
      scrubJson({
        value,
        text: (item) => text(window, item),
        person: (id) =>
          Option.map(
            Option.liftPredicate(id, (candidate) => known.has(candidate)),
            person,
          ),
      }),
  } satisfies Pseudonymiser;
};

export const pseudonymiserFor = (context: FeedContext, windows: ReadonlyArray<string>) =>
  makePseudonymiser({ secret: context.secret, people: context.people, windows });
