import { Array, Option, Predicate, Record } from "effect";

export const DELETED = "[deleted]";

const ID_TOKEN = /[\p{L}\p{N}_-]{16,}/gu;

const RECORD_ID_KEYS = ["id", "messageId"] as const;

const mentionsGone = (gone: ReadonlySet<string>, text: string) =>
  gone.has(text) ||
  Array.some(Array.fromIterable(text.matchAll(ID_TOKEN)), ([token]) => gone.has(token));

export const redactText = (gone: ReadonlySet<string>, text: string) =>
  mentionsGone(gone, text) ? DELETED : text;

export const redactIds = (gone: ReadonlySet<string>, ids: ReadonlyArray<string>) =>
  Array.map(ids, (id) => (gone.has(id) ? DELETED : id));

const isGoneRecord = (gone: ReadonlySet<string>, value: Readonly<Record<string, unknown>>) =>
  Array.some(RECORD_ID_KEYS, (key) => {
    const id = value[key];

    return Predicate.isString(id) && gone.has(id);
  });

export const redactJson = (gone: ReadonlySet<string>, value: unknown): unknown => {
  if (Predicate.isString(value)) return redactText(gone, value);
  if (Array.isArray(value)) return Array.map(value, (item) => redactJson(gone, item));
  if (!Predicate.isRecord(value)) return value;
  if (isGoneRecord(gone, value)) return { id: DELETED };

  return Record.fromEntries(
    Array.filterMap(Record.toEntries(value), ([key, item]) =>
      gone.has(key) ? Option.none() : Option.some([key, redactJson(gone, item)] as const),
    ),
  );
};

const locatedIds = (value: unknown): ReadonlyArray<string> => {
  if (Array.isArray(value)) return Array.flatMap(value, locatedIds);
  if (!Predicate.isRecord(value)) return [];

  return [
    ...Record.keys(value),
    ...Array.filter(
      Array.map(RECORD_ID_KEYS, (key) => value[key]),
      Predicate.isString,
    ),
    ...Array.flatMap(Record.values(value), locatedIds),
  ];
};

export interface RedactPayloadsOptions<K extends string> {
  readonly payloads: Readonly<Record<K, unknown>>;
  readonly declared: ReadonlyArray<string>;
  readonly gone: ReadonlySet<string>;
}

export const redactPayloads = <K extends string>({
  payloads,
  declared,
  gone,
}: RedactPayloadsOptions<K>) => {
  const located = new Set(locatedIds(Record.values(payloads)));
  const withheld = Array.some(declared, (id) => gone.has(id) && !located.has(id));

  return {
    withheld,
    payloads: Record.map(payloads, (value) => (withheld ? null : redactJson(gone, value))),
  };
};
