import { Array, Either, HashSet, Option, ParseResult, Predicate, Record, Schema } from "effect";

const DECODE_OPTIONS = { errors: "all", onExcessProperty: "ignore" } as const;

const BEHAVIOUR_KEYS = HashSet.fromIterable<PropertyKey>([
  "action",
  "confirm",
  "intent",
  "onChange",
  "search",
  "anonymous",
]);

const decodeRecord = Schema.decodeUnknownOption(
  Schema.Record({ key: Schema.String, value: Schema.Unknown }),
);

const invalidKeysOf = (error: ParseResult.ParseError) =>
  HashSet.fromIterable(
    Array.filterMap(ParseResult.ArrayFormatter.formatErrorSync(error), ({ path }) =>
      Array.head(path),
    ),
  );

const onlyDecorationsInvalid = (invalid: HashSet.HashSet<PropertyKey>) =>
  HashSet.size(invalid) > 0 && !HashSet.some(invalid, (key) => HashSet.has(BEHAVIOUR_KEYS, key));

const isDropped = (invalid: HashSet.HashSet<PropertyKey>, key: string) =>
  HashSet.has(invalid, key) || (key === "iconOnly" && HashSet.has(invalid, "icon"));

export const decodeAttrs = <A, I>(schema: Schema.Schema<A, I>, attrs: unknown) =>
  Option.flatMap(
    Option.map(decodeRecord(attrs), Record.filter(Predicate.isNotUndefined)),
    (record) =>
      Either.match(Schema.decodeUnknownEither(schema, DECODE_OPTIONS)(record), {
        onRight: Option.some,
        onLeft: (error) => {
          const invalid = invalidKeysOf(error);

          return onlyDecorationsInvalid(invalid)
            ? Schema.decodeUnknownOption(
                schema,
                DECODE_OPTIONS,
              )(Record.filter(record, (_, key) => !isDropped(invalid, key)))
            : Option.none<A>();
        },
      }),
  );

export const lenientAttrs = <A, I>(schema: Schema.Schema<A, I>, attrs: unknown) =>
  Option.getOrElse(decodeAttrs(schema, attrs), (): Partial<A> => ({}));
