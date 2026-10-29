import type { MemoryScope } from "@reintersect/agent-memory";
import type { StoryGate } from "@reintersect/effect/schema";
import type { StoryMemoryFacts, StoryReadDraft, StoryReader } from "#stories/write/loopTypes";
import type { ReadFactsOptions } from "#stories/write/readFacts";
import type { StoryPassContext } from "#stories/write/types";
import { AGENT_MEMORY_CURRENT_WHERE, PrismaService } from "@reintersect/database";
import { redactSecrets } from "@reintersect/effect/utils";
import { Array, Duration, Effect, HashMap, Number, Option, Order, pipe, String } from "effect";
import { promptMemoryText } from "#ai/prompts/index";
import { retrieveCircleFirst } from "#memory/retrieveCircleFirst";
import { cutExcerpt } from "#stories/write/evidence/excerpt";
import { loadCircleGates, loadDecisionFacts, loadMessageFacts } from "#stories/write/readFacts";

export const STORY_MEMORY_PREFETCH_LIMIT = 8;

export const STORY_MEMORY_PREFETCH_TIMEOUT = Duration.seconds(5);

const STORY_MEMORY_QUERY_MAX_CHARS = 500;

const STORY_MEMORY_QUERY_EXCERPTS = 3;

const STORY_MEMORY_HOPS = 1;

const FRESH_KEY = /^e\d+$/;

export interface StoryMemoryScopes {
  readonly own: ReadonlyArray<MemoryScope>;
  readonly public: ReadonlyArray<MemoryScope>;
}

interface MemorySourceRow {
  readonly postId: string | null;
  readonly replyId: string | null;
  readonly decisionId: string | null;
}

export const loadMemoryFacts = Effect.fn("stories.write.memory.facts")(function* ({
  organizationId,
  ids,
}: ReadFactsOptions) {
  const db = yield* PrismaService;

  if (!Array.isNonEmptyReadonlyArray(ids)) return HashMap.empty<string, StoryMemoryFacts>();

  const memories = yield* db.agentMemory.findMany({
    where: {
      ...AGENT_MEMORY_CURRENT_WHERE,
      id: { in: Array.dedupe(ids) },
      organizationId,
      scopeKind: { in: ["workspace", "circle"] },
    },
    select: {
      id: true,
      scopeKind: true,
      teamId: true,
      provenance: {
        orderBy: [{ observedAt: "desc" }, { id: "asc" }],
        select: { postId: true, replyId: true, decisionId: true },
      },
    },
  });
  const sources = Array.flatMap(memories, ({ provenance }) => provenance);
  const circles = yield* loadCircleGates({
    organizationId,
    ids: Array.getSomes(Array.map(memories, ({ teamId }) => Option.fromNullable(teamId))),
  });
  const decisions = yield* loadDecisionFacts({
    organizationId,
    ids: Array.getSomes(Array.map(sources, ({ decisionId }) => Option.fromNullable(decisionId))),
  });
  const messages = yield* loadMessageFacts({
    organizationId,
    ids: Array.getSomes(
      Array.map(sources, ({ replyId, postId }) => Option.fromNullable(replyId ?? postId)),
    ),
  });

  const sourceOf = (rows: ReadonlyArray<MemorySourceRow>) =>
    Array.findFirst(rows, ({ decisionId, replyId, postId }) =>
      Option.orElse(
        Option.flatMap(Option.fromNullable(decisionId), (id) => HashMap.get(decisions, id)),
        () =>
          Option.flatMap(Option.fromNullable(replyId ?? postId), (id) => HashMap.get(messages, id)),
      ),
    );

  return HashMap.fromIterable(
    Array.filterMap(memories, ({ id, scopeKind, teamId, provenance }) =>
      Option.map(
        scopeKind === "workspace"
          ? Option.some<StoryGate | null>(null)
          : Option.flatMap(Option.fromNullable(teamId), (circleId) =>
              HashMap.get(circles, circleId),
            ),
        (scopeGate): readonly [string, StoryMemoryFacts] => [
          id,
          { scopeGate, source: sourceOf(provenance) },
        ],
      ),
    ),
  );
});

export interface StoryMemoryHit {
  readonly id: string;
  readonly text: string;
}

export interface MemoryDraftsOptions {
  readonly memories: ReadonlyArray<StoryMemoryHit>;
  readonly facts: HashMap.HashMap<string, StoryMemoryFacts>;
  readonly covered: (gate: StoryGate | null) => boolean;
}

export const memoryDrafts = ({ memories, facts, covered }: MemoryDraftsOptions) =>
  Array.filterMap(memories, ({ id, text }) =>
    pipe(
      HashMap.get(facts, id),
      Option.filter(({ scopeGate }) => covered(scopeGate)),
      Option.flatMap(({ source }) => source),
      Option.filter(({ gate }) => covered(gate)),
      Option.map((source): StoryReadDraft => ({ ...source, excerpt: cutExcerpt(text) })),
    ),
  );

const byKeyNumber = Order.mapInput(Order.number, (key: string) =>
  Option.getOrElse(Number.parse(key.slice(1)), () => 0),
);

export const storyMemoryQuery = ({ title, evidence }: StoryPassContext) =>
  pipe(
    Array.fromIterable(evidence.keys()),
    Array.filter((key) => FRESH_KEY.test(key)),
    Array.sort(byKeyNumber),
    Array.take(STORY_MEMORY_QUERY_EXCERPTS),
    Array.filterMap((key) =>
      Option.map(Option.fromNullable(evidence.get(key)), (entry) => entry.excerpt),
    ),
    (excerpts) => Array.join([title.title, ...excerpts], " "),
    String.trim,
    (query) => query.slice(0, STORY_MEMORY_QUERY_MAX_CHARS),
  );

export interface PrefetchStoryMemoriesOptions {
  readonly ctx: StoryPassContext;
  readonly reader: StoryReader;
  readonly scopes: StoryMemoryScopes;
  readonly sensitiveValues: ReadonlyArray<string>;
}

export const prefetchStoryMemories = ({
  ctx,
  reader,
  scopes,
  sensitiveValues,
}: PrefetchStoryMemoriesOptions) =>
  Effect.gen(function* () {
    const retrieved = yield* retrieveCircleFirst({
      entityIndex: false,
      hops: STORY_MEMORY_HOPS,
      limit: STORY_MEMORY_PREFETCH_LIMIT,
      query: storyMemoryQuery(ctx),
      ownScopes: scopes.own,
      publicScopes: scopes.public,
      subject: reader,
    });
    const facts = yield* loadMemoryFacts({
      organizationId: reader.orgId,
      ids: Array.map(retrieved, ({ id }) => id),
    });

    return memoryDrafts({
      memories: Array.map(retrieved, ({ id, text }) => ({
        id,
        text: promptMemoryText(redactSecrets(text, sensitiveValues)),
      })),
      facts,
      covered: ctx.covered,
    });
  }).pipe(
    Effect.timeout(STORY_MEMORY_PREFETCH_TIMEOUT),
    Effect.catchAll((cause) =>
      Effect.logWarning("Writing the story pass without prefetched memory", {
        cause,
        storyId: ctx.storyId,
      }).pipe(Effect.as(Array.empty<StoryReadDraft>())),
    ),
    Effect.withSpan("stories.write.memory.prefetch"),
  );
