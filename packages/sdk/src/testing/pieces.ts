import type { ReintersectAppCompiledPattern } from "@reintersect/api/apps";
import type { Session } from "./state";
import type { EmitOptions, ResolvedReference } from "./types";
import {
  compareReferencePatternSpecificity,
  compileReferencePattern,
  fallbackPublicSuffixList,
  matchReferencePattern,
} from "@reintersect/api/apps";
import { Array, Effect, Either, Option, Order, pipe, Record } from "effect";
import { checkRendered } from "./blocks";
import { deliver } from "./deliver";
import { ReintersectTestReferenceUnmatchedError } from "./errors";
import { EventOutcomeSchema, ResolvedSchema, SearchHitsSchema } from "./wire";

interface PatternMatch {
  readonly kind: string;
  readonly patternId: string;
  readonly compiled: ReintersectAppCompiledPattern;
  readonly params: Readonly<Record<string, string>>;
}

const matchesOf = (session: Session, url: string) =>
  Array.flatMap(session.state.spec.references, (reference) =>
    Array.filterMap(Record.toEntries(reference.patterns), ([patternId, pattern]) =>
      pipe(
        Either.getRight(
          compileReferencePattern(pattern, { publicSuffixes: fallbackPublicSuffixList }),
        ),
        Option.flatMap((compiled) =>
          Option.map(matchReferencePattern(compiled, url), (params) => ({
            kind: reference.kind,
            patternId,
            compiled,
            params,
          })),
        ),
      ),
    ),
  );

const bestMatch = (session: Session, url: string) =>
  pipe(
    matchesOf(session, url),
    Array.sort(
      Order.mapInput(compareReferencePatternSpecificity, (match: PatternMatch) => match.compiled),
    ),
    Array.head,
  );

export const resolveReference = Effect.fn("ReintersectTest.resolveReference")(function* (
  session: Session,
  url: string,
) {
  const match = yield* Option.match(bestMatch(session, url), {
    onNone: () =>
      Effect.fail(
        new ReintersectTestReferenceUnmatchedError({
          message: `No reference pattern in this app matches ${url}.`,
          url,
        }),
      ),
    onSome: Effect.succeed,
  });
  const { items } = yield* deliver({
    session,
    type: "reference.resolve",
    data: { items: [{ kind: match.kind, patternId: match.patternId, params: match.params, url }] },
    result: ResolvedSchema,
  });
  const [item] = items;

  if (item?.block !== undefined) yield* checkRendered(session, item.block);
  return (item ?? { url, access: "notFound" }) satisfies ResolvedReference;
});

export interface ReferenceSearch {
  readonly kind: string;
  readonly query: string;
  readonly limit: number;
}

export const searchReferences = Effect.fn("ReintersectTest.searchReferences")(function* (
  session: Session,
  search: ReferenceSearch,
) {
  const { items } = yield* deliver({
    session,
    type: "reference.search",
    data: search,
    result: SearchHitsSchema,
  });

  return items;
});

export interface EventDelivery {
  readonly type: string;
  readonly data: unknown;
  readonly options: EmitOptions;
}

export const emitEvent = Effect.fn("ReintersectTest.emit")(function* (
  session: Session,
  event: EventDelivery,
) {
  return yield* deliver({
    session,
    type: event.type,
    data: event.data,
    result: EventOutcomeSchema,
    webhookId: event.options.webhookId,
  });
});
