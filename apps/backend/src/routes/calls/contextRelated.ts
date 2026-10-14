import type { MemorySubject } from "@reintersect/agent-memory";
import type { MemoryKind } from "@reintersect/agent-memory/schema";
import type { Paid } from "#middleware/index";
import type { CallRelated, CallRelatedKind } from "#schema/index";
import type { SearchAnswerDecision, SourceLinkRow } from "#searchAnswer/citations";
import {
  AgentMemory,
  MEMORY_SOURCE_LINK_SELECT,
  memorySourcePermalink,
} from "@reintersect/agent-memory";
import { ReintersectSearch } from "@reintersect/background-jobs/ai/tools";
import {
  AGENT_MEMORY_CURRENT_WHERE,
  agentMemoryAccessibleBy,
  PrismaService,
} from "@reintersect/database";
import { getConversationPermalink } from "@reintersect/effect/schema";
import { appUrl } from "@reintersect/effect/utils";
import { Array, Effect, HashMap, Match, Option, pipe, String } from "effect";
import { SEARCH_ANSWER_QUERY_MAX_LENGTH } from "#schema/index";
import { readableSourceWhere } from "#searchAnswer/citations";
import { memberCircleIds, memberScopes, memoryDecisions } from "#searchAnswer/retrieval";

const RELATED_LIMIT = 5;
const RELATED_MEMORY_LIMIT = 8;
const RELATED_SEARCH_LIMIT = 12;
const RELATED_SEARCH_KINDS = ["decision", "conversation", "reply", "call"] as const;
const CALL_MOMENT_CITE = /^\[s\d+\]\s*/u;

interface RelatedEntry {
  readonly key: string;
  readonly related: CallRelated;
}

interface RelatedCall {
  readonly id: string;
  readonly postId: string;
}

interface RelatedMemoryRow {
  readonly id: string;
  readonly kind: MemoryKind;
  readonly text: string;
  readonly createdAt: Date;
  readonly team: { readonly name: string; readonly emoji: string } | null;
  readonly provenance: ReadonlyArray<SourceLinkRow>;
}

type RelatedSearchResult = Effect.Effect.Success<
  ReturnType<ReintersectSearch["search"]>
>["results"][number];

interface MemoryEntryOptions {
  readonly call: RelatedCall;
  readonly decision: Option.Option<SearchAnswerDecision>;
  readonly row: RelatedMemoryRow;
}

const memoryEntry = ({ call, decision, row }: MemoryEntryOptions) => {
  const link = Array.head(row.provenance);
  const fromThisCall = Option.exists(
    link,
    (source) => source.call?.id === call.id || source.post?.id === call.postId,
  );

  if (fromThisCall) return Option.none<RelatedEntry>();

  const shared = {
    id: row.id,
    quote: Option.getOrNull(Option.flatMapNullable(link, ({ quote }) => quote)),
    circleName: row.team?.name ?? null,
    circleEmoji: row.team?.emoji ?? null,
    at: Option.match(link, {
      onNone: () => row.createdAt.getTime(),
      onSome: ({ observedAt }) => observedAt.getTime(),
    }),
  };

  return Option.match(decision, {
    onSome: (record) =>
      Option.liftPredicate<RelatedEntry>(
        {
          key: `decision:${record.decisionId}`,
          related: {
            ...shared,
            kind: "decision",
            title: record.title,
            permalink: getConversationPermalink({
              origin: appUrl,
              postId: record.postId,
              teamSlug: record.teamSlug,
            }),
          },
        },
        () => record.postId !== call.postId,
      ),
    onNone: () =>
      Option.map(
        Option.flatMap(link, memorySourcePermalink),
        (permalink): RelatedEntry => ({
          key: `memory:${row.id}`,
          related: {
            ...shared,
            kind: row.kind === "decision" ? "decision" : "commitment",
            title: row.text,
            permalink,
          },
        }),
      ),
  });
};

interface RelatedMemoriesOptions {
  readonly call: RelatedCall;
  readonly nowMs: number;
  readonly query: string;
  readonly subject: MemorySubject;
}

const relatedMemories = Effect.fn("calls.context.related.memories")(
  function* ({ call, nowMs, query, subject }: RelatedMemoriesOptions) {
    const agentMemory = yield* AgentMemory;
    const db = yield* PrismaService;

    const circleIds = yield* memberCircleIds(subject.memberId);
    const retrieved = yield* agentMemory.retrieve({
      entityIndex: false,
      excludeKept: true,
      hops: 0,
      limit: RELATED_MEMORY_LIMIT,
      query,
      scopes: memberScopes({ circleIds, memberId: subject.memberId, orgId: subject.orgId }),
      subject,
    });
    const memoryIds = pipe(
      retrieved,
      Array.filter(({ kind }) => kind === "decision" || kind === "commitment"),
      Array.map(({ id }) => id),
    );

    if (memoryIds.length === 0) return Array.empty<RelatedEntry>();

    const [rows, decisions] = yield* Effect.all(
      [
        db.agentMemory.findMany({
          where: {
            id: { in: memoryIds },
            ...AGENT_MEMORY_CURRENT_WHERE,
            AND: [
              agentMemoryAccessibleBy(subject),
              { OR: [{ kind: "decision" }, { kind: "commitment", keptAt: null }] },
              { OR: [{ validUntil: null }, { validUntil: { gt: new Date(nowMs) } }] },
            ],
          },
          select: {
            id: true,
            kind: true,
            text: true,
            createdAt: true,
            team: { select: { name: true, emoji: true } },
            provenance: {
              take: 1,
              orderBy: { createdAt: "desc" },
              where: readableSourceWhere(subject),
              select: MEMORY_SOURCE_LINK_SELECT,
            },
          },
        }),
        memoryDecisions({ circleIds, memoryIds }),
      ],
      { concurrency: 2 },
    );
    const rowsById = HashMap.fromIterable(rows.map((row) => [row.id, row] as const));

    return Array.filterMap(memoryIds, (id) =>
      Option.flatMap(HashMap.get(rowsById, id), (row) =>
        memoryEntry({ call, decision: HashMap.get(decisions, id), row }),
      ),
    );
  },
  (effect) =>
    effect.pipe(
      Effect.catchAll((error) =>
        Effect.logWarning("The related memories could not be gathered", error).pipe(
          Effect.as(Array.empty<RelatedEntry>()),
        ),
      ),
    ),
);

interface SearchEntryFields {
  readonly id: string;
  readonly kind: CallRelatedKind;
  readonly title: string;
  readonly quote: string;
  readonly circle: { readonly name: string; readonly emoji: string };
  readonly permalink: string;
  readonly at: Date;
  readonly excluded: boolean;
}

const searchEntry = ({ at, circle, excluded, quote, ...fields }: SearchEntryFields) =>
  Option.liftPredicate<RelatedEntry>(
    {
      key: `${fields.kind}:${fields.id}`,
      related: {
        ...fields,
        quote: String.isEmpty(quote) ? null : quote,
        circleName: circle.name,
        circleEmoji: circle.emoji,
        at: at.getTime(),
      },
    },
    () => !excluded,
  );

const callMomentQuote = (excerpt: string) =>
  pipe(
    Array.head(excerpt.split("\n")),
    Option.map((line) => line.replace(CALL_MOMENT_CITE, "").trim()),
    Option.getOrElse(() => ""),
  );

interface SearchResultEntryOptions {
  readonly call: RelatedCall;
  readonly result: RelatedSearchResult;
}

const searchResultEntry = ({ call, result }: SearchResultEntryOptions) =>
  Match.value(result).pipe(
    Match.when({ kind: "decision" }, (found) =>
      searchEntry({
        id: found.id,
        kind: "decision",
        title: found.title,
        quote: found.excerpt,
        circle: found.circle,
        permalink: found.url,
        at: found.decidedAt,
        excluded: found.conversationId === call.postId,
      }),
    ),
    Match.when({ kind: "conversation" }, (found) =>
      searchEntry({
        id: found.id,
        kind: "conversation",
        title: found.title,
        quote: found.excerpt,
        circle: found.circle,
        permalink: found.url,
        at: found.createdAt,
        excluded: found.id === call.postId,
      }),
    ),
    Match.when({ kind: "reply" }, (found) =>
      searchEntry({
        id: found.id,
        kind: "reply",
        title: found.conversationTitle,
        quote: found.excerpt,
        circle: found.circle,
        permalink: found.url,
        at: found.createdAt,
        excluded: found.conversationId === call.postId,
      }),
    ),
    Match.when({ kind: "chatMessage" }, (found) =>
      searchEntry({
        id: found.messageId,
        kind: "reply",
        title: found.conversationTitle ?? found.circle.name,
        quote: found.excerpt,
        circle: found.circle,
        permalink: found.link,
        at: found.createdAt,
        excluded: found.conversationId === call.postId,
      }),
    ),
    Match.when({ kind: "call" }, (found) =>
      searchEntry({
        id: found.id,
        kind: "call",
        title: found.title,
        quote: callMomentQuote(found.excerpt),
        circle: found.circle,
        permalink: found.url,
        at: found.heldAt,
        excluded: found.id === call.id,
      }),
    ),
    Match.orElse(() => Option.none<RelatedEntry>()),
  );

interface RelatedSearchOptions {
  readonly call: RelatedCall;
  readonly query: string;
  readonly subject: MemorySubject;
}

const relatedSearchResults = Effect.fn("calls.context.related.search")(
  function* ({ call, query, subject }: RelatedSearchOptions) {
    const search = yield* ReintersectSearch;

    const page = yield* search.search({
      input: { query, kinds: RELATED_SEARCH_KINDS, limit: RELATED_SEARCH_LIMIT },
      subject,
    });

    return Array.filterMap(page.results, (result) => searchResultEntry({ call, result }));
  },
  (effect) =>
    effect.pipe(
      Effect.catchAll((error) =>
        Effect.logWarning("The related threads and calls could not be searched", error).pipe(
          Effect.as(Array.empty<RelatedEntry>()),
        ),
      ),
    ),
);

export interface CallRelatedForOptions {
  readonly auth: Pick<Paid, "member" | "org" | "user">;
  readonly call: RelatedCall;
  readonly nowMs: number;
  readonly topics: ReadonlyArray<string>;
}

export const callRelatedFor = Effect.fn("calls.context.related")(function* ({
  auth,
  call,
  nowMs,
  topics,
}: CallRelatedForOptions) {
  const query = topics.join(", ").trim().slice(0, SEARCH_ANSWER_QUERY_MAX_LENGTH);

  if (query === "") return Array.empty<CallRelated>();

  const subject = { memberId: auth.member.id, orgId: auth.org.id, userId: auth.user.id };
  const [memories, found] = yield* Effect.all(
    [
      relatedMemories({ call, nowMs, query, subject }),
      relatedSearchResults({ call, query, subject }),
    ],
    { concurrency: 2 },
  );

  return pipe(
    Array.appendAll(memories, found),
    Array.dedupeWith((left, right) => left.key === right.key),
    Array.take(RELATED_LIMIT),
    Array.map(({ related }) => related),
  );
});
