import type { Prisma } from "@reintersect/database";
import type { MemoryScope } from "#schema/index";
import { PrismaService } from "@reintersect/database";
import { Effect, Array as EffectArray, HashSet, pipe } from "effect";
import { normalizeEntityName, scopeKey } from "#schema/index";
import { findAliasCanonicals } from "./aliases";
import { MEMORY_ENTITY_QUERY_LIMIT, MEMORY_QUERY_ENTITY_MAX } from "./constants";
import { searchEntityIndex } from "./entityIndex";

const MAX_ENTITY_WORDS = 4;

const QUERY_STARTER_STOPLIST = HashSet.make(
  "the",
  "what",
  "which",
  "whose",
  "whom",
  "how",
  "who",
  "when",
  "where",
  "why",
  "is",
  "are",
  "was",
  "were",
  "does",
  "has",
  "have",
  "had",
  "can",
  "could",
  "will",
  "would",
  "should",
  "did",
  "do",
  "i",
);

const QUOTED_SPAN = /"([^"\n]+)"|“([^”\n]+)”|'([^'\n]+)'|‘([^’\n]+)’/gu;
const IDENTIFIER = /\p{L}[\p{L}\p{N}-]*(?:[/_.][\p{L}\p{N}-]+)+/gu;
const SENTENCE_BOUNDARY = /(?<=[.!?])\s+/u;
const SEGMENT_BOUNDARY = /[^\p{L}\p{N}'’&\-\s]+/u;
const WORD = /[\p{L}\p{N}][\p{L}\p{N}'’&-]*/gu;
const CAPITALISED = /^\p{Lu}/u;
const LEADING_DIGIT = /^\p{N}/u;

const matchesOf = (text: string, pattern: RegExp) => [...text.matchAll(pattern)];

const quotedSpans = (text: string) =>
  pipe(
    matchesOf(text, QUOTED_SPAN),
    EffectArray.filterMap((match) =>
      EffectArray.findFirst(match.slice(1), (group) => typeof group === "string"),
    ),
    EffectArray.filter((span) => (span.match(WORD) ?? []).length <= MAX_ENTITY_WORDS),
  );

const identifiers = (text: string) =>
  pipe(
    matchesOf(text, IDENTIFIER),
    EffectArray.map((match) => match[0]),
  );

const eligibleToken = (token: string, sentenceInitial: boolean) =>
  CAPITALISED.test(token) &&
  !LEADING_DIGIT.test(token) &&
  !(sentenceInitial && HashSet.has(QUERY_STARTER_STOPLIST, token.toLowerCase()));

const capitalisedRuns = (segment: string, opensSentence: boolean) => {
  const tokens = pipe(
    segment.match(WORD) ?? EffectArray.empty<string>(),
    EffectArray.map((token, index) => ({
      token,
      eligible: eligibleToken(token, opensSentence && index === 0),
    })),
  );

  if (!EffectArray.isNonEmptyReadonlyArray(tokens)) return EffectArray.empty<string>();

  return pipe(
    EffectArray.groupWith(tokens, (left, right) => left.eligible === right.eligible),
    EffectArray.filter((run) => EffectArray.headNonEmpty(run).eligible),
    EffectArray.map((run) =>
      run
        .slice(0, MAX_ENTITY_WORDS)
        .map(({ token }) => token)
        .join(" "),
    ),
  );
};

const capitalisedSpans = (text: string) =>
  pipe(
    text.split(SENTENCE_BOUNDARY),
    EffectArray.flatMap((sentence) =>
      pipe(
        sentence.split(SEGMENT_BOUNDARY),
        EffectArray.flatMap((segment, index) => capitalisedRuns(segment, index === 0)),
      ),
    ),
  );

const MEMORY_QUERY_PHRASE_LIMIT = 6;

const PHRASE_WORD = "\\p{L}[\\p{L}'’-]*";
const POSSESSIVE = new RegExp(
  `\\b(my|our)\\s+(${PHRASE_WORD})(?:\\s+(${PHRASE_WORD}))?(?:\\s+(${PHRASE_WORD}))?`,
  "giu",
);
const THE_THING = new RegExp(
  `\\bthe\\s+(${PHRASE_WORD})(?:\\s+(${PHRASE_WORD}))?\\s+(thing|service|repo|repository|app|project|pipeline|bot|dashboard|index)\\b`,
  "giu",
);

const POSSESSIVE_START = /^(my|our)\s/u;

const isPossessivePhrase = (name: string) => POSSESSIVE_START.test(name);

const possessivePrefixes = (match: RegExpExecArray) => {
  const [, owner, first, second, third] = match;
  const words = EffectArray.filter([first, second, third], (word) => word !== undefined);

  return EffectArray.map(words, (_, index) =>
    [owner, ...EffectArray.take(words, index + 1)].join(" "),
  );
};

export const possessivePhrases = (text: string) =>
  pipe(
    [
      ...pipe(matchesOf(text, POSSESSIVE), EffectArray.flatMap(possessivePrefixes)),
      ...pipe(
        matchesOf(text, THE_THING),
        EffectArray.map((match) => match[0]),
      ),
    ],
    EffectArray.map(normalizeEntityName),
    EffectArray.filter((phrase) => phrase.length > 0),
    EffectArray.dedupe,
    EffectArray.take(MEMORY_QUERY_PHRASE_LIMIT),
  );

export const queryEntityCandidates = (text: string) =>
  pipe(
    [
      ...quotedSpans(text),
      ...identifiers(text),
      ...capitalisedSpans(text),
      ...possessivePhrases(text),
    ],
    EffectArray.map(normalizeEntityName),
    EffectArray.filter((name) => name.length > 0),
    EffectArray.dedupe,
    EffectArray.take(MEMORY_ENTITY_QUERY_LIMIT),
  );

export interface ConfirmQueryEntitiesOptions {
  readonly entityIndex?: boolean;
  readonly keywordOnly?: boolean;
  readonly nameForms?: "all" | "people";
  readonly names: ReadonlyArray<string>;
  readonly organizationId: string;
  readonly scopes: ReadonlyArray<MemoryScope>;
}

const INDEX_LOOKUP_MIN_CHARS = 4;

const indexedNames = Effect.fn("agentMemory.confirmQueryEntities.index")(function* ({
  keywordOnly,
  names,
  organizationId,
  scopes,
}: Required<Omit<ConfirmQueryEntitiesOptions, "entityIndex" | "nameForms">>) {
  const lookups = EffectArray.filter(
    names,
    (name) => name.length >= INDEX_LOOKUP_MIN_CHARS && !isPossessivePhrase(name),
  );

  if (lookups.length === 0) return EffectArray.empty<string>();

  return yield* searchEntityIndex({ keywordOnly, names: lookups, organizationId, scopes }).pipe(
    Effect.map(EffectArray.map(({ normalizedName }) => normalizedName)),
    Effect.catchAllCause((cause) =>
      Effect.logWarning("Could not resolve query names through the entities index", { cause }).pipe(
        Effect.as(EffectArray.empty<string>()),
      ),
    ),
  );
});

const NAME_TOKEN_SEPARATOR = " ";

const LIKE_WILDCARD = /[\\%_]/gu;

const escapeLikePattern = (name: string) => name.replace(LIKE_WILDCARD, "\\$&");

interface NameFormsOptions {
  readonly nameForms: "all" | "people";
  readonly names: ReadonlyArray<string>;
  readonly organizationId: string;
  readonly scopes: ReadonlyArray<MemoryScope>;
}

const otherNameForms = Effect.fn("agentMemory.confirmQueryEntities.forms")(function* ({
  nameForms,
  names,
  organizationId,
  scopes,
}: NameFormsOptions) {
  const db = yield* PrismaService;

  const [shorter, longer] = EffectArray.partition(names, (name) =>
    name.includes(NAME_TOKEN_SEPARATOR),
  );
  const firstTokens = pipe(
    longer,
    EffectArray.filterMap((name) => EffectArray.head(name.split(NAME_TOKEN_SEPARATOR))),
    EffectArray.dedupe,
  );
  const passes: ReadonlyArray<Prisma.AgentMemoryEntityWhereInput> = [
    ...EffectArray.map(shorter, (name) => ({
      normalizedName: { startsWith: `${escapeLikePattern(name)}${NAME_TOKEN_SEPARATOR}` },
    })),
    ...(firstTokens.length === 0 ? [] : [{ normalizedName: { in: [...firstTokens] } }]),
  ];

  if (passes.length === 0) return EffectArray.empty<string>();

  const rows = yield* db.agentMemoryEntity.groupBy({
    by: ["normalizedName"],
    where: {
      organizationId,
      scopeKey: { in: scopes.map(scopeKey) },
      type: nameForms === "people" ? "person" : undefined,
      OR: [...passes],
    },
    orderBy: { normalizedName: "asc" },
    take: MEMORY_QUERY_ENTITY_MAX,
  });

  return rows.map(({ normalizedName }) => normalizedName);
});

export const confirmQueryEntities = Effect.fn("agentMemory.confirmQueryEntities")(function* ({
  entityIndex = true,
  keywordOnly = true,
  nameForms = "all",
  names,
  organizationId,
  scopes,
}: ConfirmQueryEntitiesOptions) {
  const db = yield* PrismaService;

  if (names.length === 0 || scopes.length === 0) return EffectArray.empty<string>();

  const rows = yield* db.agentMemoryEntity.groupBy({
    by: ["normalizedName"],
    where: {
      organizationId,
      scopeKey: { in: scopes.map(scopeKey) },
      normalizedName: { in: [...names] },
    },
    orderBy: { normalizedName: "asc" },
    take: MEMORY_QUERY_ENTITY_MAX,
  });
  const exact = rows.map(({ normalizedName }) => normalizedName);
  const confirmed = HashSet.fromIterable(exact);
  const unresolved = EffectArray.filter(names, (name) => !HashSet.has(confirmed, name));
  const aliased = yield* findAliasCanonicals({ names: unresolved, organizationId, scopes });
  const aliasResolved = HashSet.fromIterable(EffectArray.map(aliased, ({ alias }) => alias));
  const unknown = EffectArray.filter(unresolved, (name) => !HashSet.has(aliasResolved, name));
  const named = [...exact, ...EffectArray.map(aliased, ({ canonical }) => canonical)];
  const forms = yield* otherNameForms({ nameForms, names: named, organizationId, scopes });
  const resolved = EffectArray.dedupe([...named, ...forms]);
  const indexed =
    !entityIndex || unknown.length === 0 || resolved.length >= MEMORY_QUERY_ENTITY_MAX
      ? EffectArray.empty<string>()
      : yield* indexedNames({ keywordOnly, names: unknown, organizationId, scopes });

  return pipe(
    [...resolved, ...indexed],
    EffectArray.dedupe,
    EffectArray.take(MEMORY_QUERY_ENTITY_MAX),
  );
});

export interface ResolveExplicitEntityOptions {
  readonly entityIndex?: boolean;
  readonly keywordOnly?: boolean;
  readonly name: string;
  readonly organizationId: string;
  readonly scopes: ReadonlyArray<MemoryScope>;
}

const widerEntityPasses = (name: string): ReadonlyArray<Prisma.AgentMemoryEntityWhereInput> => {
  const pattern = escapeLikePattern(name);

  return [
    { normalizedName: { startsWith: `${pattern} ` } },
    {
      OR: [
        { normalizedName: { contains: ` ${pattern} ` } },
        { normalizedName: { endsWith: ` ${pattern}` } },
      ],
    },
  ];
};

export const resolveExplicitEntity = Effect.fn("agentMemory.resolveExplicitEntity")(function* ({
  entityIndex = true,
  keywordOnly = true,
  name,
  organizationId,
  scopes,
}: ResolveExplicitEntityOptions) {
  const db = yield* PrismaService;

  const normalized = normalizeEntityName(name);

  if (normalized.length === 0 || scopes.length === 0) return EffectArray.empty<string>();

  const keys = scopes.map(scopeKey);
  const storedPass = (pass: Prisma.AgentMemoryEntityWhereInput) =>
    db.agentMemoryEntity
      .groupBy({
        by: ["normalizedName"],
        where: { ...pass, organizationId, scopeKey: { in: keys } },
        orderBy: { normalizedName: "asc" },
        take: MEMORY_QUERY_ENTITY_MAX,
      })
      .pipe(Effect.map((rows) => rows.map(({ normalizedName }) => normalizedName)));

  const exact = yield* storedPass({ normalizedName: normalized });

  if (exact.length > 0) return exact;

  const aliased = yield* findAliasCanonicals({ names: [normalized], organizationId, scopes });

  if (aliased.length > 0) {
    return EffectArray.dedupe(EffectArray.map(aliased, ({ canonical }) => canonical));
  }

  const wider = yield* Effect.reduce(
    widerEntityPasses(normalized),
    EffectArray.empty<string>(),
    (resolved, pass) => (resolved.length > 0 ? Effect.succeed(resolved) : storedPass(pass)),
  );

  if (wider.length > 0 || !entityIndex) return wider;

  return yield* indexedNames({ keywordOnly, names: [normalized], organizationId, scopes });
});
