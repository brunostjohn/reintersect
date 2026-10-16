import type {
  ReintersectAppCompiledPattern,
  ReintersectAppPatternHost,
  ReintersectAppPatternSegment,
} from "./types";
import { Array, Match, Option, Order, pipe, Record } from "effect";

type ParamEntry = readonly [string, string];

const parseUrl = Option.liftThrowable((url: string) => new URL(url));

const hostMatches = (host: ReintersectAppPatternHost, hostname: string) =>
  Match.value(host).pipe(
    Match.discriminatorsExhaustive("kind")({
      exact: ({ name }) => hostname === name,
      subdomains: ({ suffix }) =>
        hostname.length > suffix.length + 1 && hostname.endsWith(`.${suffix}`),
      optionalSubdomains: ({ suffix }) => hostname === suffix || hostname.endsWith(`.${suffix}`),
    }),
  );

const matchSegment = (segment: ReintersectAppPatternSegment, part: string) =>
  Match.value(segment).pipe(
    Match.discriminatorsExhaustive("kind")({
      literal: ({ value }) => Option.liftPredicate(Array.empty<ParamEntry>(), () => part === value),
      param: ({ name }) =>
        Option.liftPredicate(Array.of<ParamEntry>([name, part]), () => part !== ""),
    }),
  );

const dropTrailingSlash = (rest: ReadonlyArray<string>, trailingSlash: boolean) =>
  trailingSlash && rest.at(-1) === "" ? rest.slice(0, -1) : rest;

const matchTail = (pattern: ReintersectAppCompiledPattern, rest: ReadonlyArray<string>) => {
  const remaining = dropTrailingSlash(rest, pattern.trailingSlash);

  return Match.value(pattern.tail).pipe(
    Match.discriminatorsExhaustive("kind")({
      none: () => Option.liftPredicate(Array.empty<ParamEntry>(), () => remaining.length === 0),
      optionalParam: ({ name }) =>
        Option.orElse(
          Option.liftPredicate(Array.empty<ParamEntry>(), () => remaining.length === 0),
          () =>
            pipe(
              Option.liftPredicate(remaining, (value) => value.length === 1),
              Option.flatMap(Array.head),
              Option.filter((value) => value !== ""),
              Option.map((value) => Array.of<ParamEntry>([name, value])),
            ),
        ),
      wildcard: () =>
        Option.liftPredicate(Array.of<ParamEntry>(["rest", rest.join("/")]), () => rest.length > 0),
    }),
  );
};

const matchPath = (pattern: ReintersectAppCompiledPattern, pathname: string) => {
  const parts = pathname.slice(1).split("/");
  const required = pattern.segments.length;

  return pipe(
    Option.liftPredicate(parts, (value) => value.length >= required),
    Option.flatMap((value) =>
      Option.all(Array.zipWith(pattern.segments, value.slice(0, required), matchSegment)),
    ),
    Option.flatMap((matched) =>
      Option.map(matchTail(pattern, parts.slice(required)), (tail) => [
        ...Array.flatten(matched),
        ...tail,
      ]),
    ),
  );
};

export const matchReferencePattern = (pattern: ReintersectAppCompiledPattern, url: string) =>
  pipe(
    parseUrl(url),
    Option.filter(
      (parsed) =>
        parsed.protocol === "https:" &&
        parsed.username === "" &&
        parsed.password === "" &&
        parsed.port === "" &&
        hostMatches(pattern.host, parsed.hostname),
    ),
    Option.flatMap((parsed) => matchPath(pattern, parsed.pathname)),
    Option.map((entries) => Record.fromEntries(entries)),
  );

const literalCharacters = (pattern: ReintersectAppCompiledPattern) =>
  Array.reduce(
    pattern.segments,
    pattern.host.kind === "exact" ? pattern.host.name.length : pattern.host.suffix.length,
    (total, segment) => (segment.kind === "literal" ? total + segment.value.length : total),
  );

const wildcardCount = (pattern: ReintersectAppCompiledPattern) =>
  Array.reduce(
    pattern.segments,
    (pattern.host.kind === "exact" ? 0 : 1) + (pattern.tail.kind === "none" ? 0 : 1),
    (total, segment) => (segment.kind === "param" ? total + 1 : total),
  );

export const compareReferencePatternSpecificity = Order.combineAll([
  Order.mapInput(Order.reverse(Order.number), literalCharacters),
  Order.mapInput(
    Order.boolean,
    (pattern: ReintersectAppCompiledPattern) => pattern.tail.kind === "wildcard",
  ),
  Order.mapInput(Order.number, wildcardCount),
]);
