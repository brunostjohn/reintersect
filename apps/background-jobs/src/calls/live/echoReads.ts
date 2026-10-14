import type {
  AgentMemory,
  ConfirmQueryEntitiesOptions,
  MemoryScope,
  MemorySubject,
  RetrievedMemory,
} from "@reintersect/agent-memory";
import type { CallHit } from "@reintersect/effect/services";
import type { LiveMemoryReach } from "./memoryReach";
import {
  confirmQueryEntities,
  MEMORY_SOURCE_LINK_SELECT,
  memorySourceLabel,
  memorySourcePermalink,
  queryEntityCandidates,
  scopeKey,
} from "@reintersect/agent-memory";
import { AGENT_MEMORY_CURRENT_WHERE, PrismaService } from "@reintersect/database";
import { type MeilisearchService, searchCalls } from "@reintersect/effect/services";
import { Array, Clock, Effect, Option, pipe } from "effect";
import { retrieveCircleFirst } from "#memory/retrieveCircleFirst";
import { ECHO_MEMORY_LIMIT, ECHO_PAST_CALL_LIMIT } from "./constants";
import {
  liveMemoryReachCache,
  liveOwnScopes,
  liveReadableCircleIds,
  liveReadableScopes,
} from "./memoryReach";

const MILLIS_PER_MINUTE = 60_000;

export interface EchoCircle {
  readonly organizationId: string;
  readonly teamId: string;
}

export interface ConfirmEchoEntitiesOptions extends EchoCircle {
  readonly nameForms: NonNullable<ConfirmQueryEntitiesOptions["nameForms"]>;
  readonly text: string;
}

export interface RetrieveEchoMemoriesOptions extends EchoCircle {
  readonly entities: ReadonlyArray<string>;
  readonly query: string;
  readonly subject: MemorySubject;
}

export interface SearchPastCallsOptions extends EchoCircle {
  readonly callId: string;
  readonly query: string;
}

export interface OpenCommitmentsForOptions extends EchoCircle {
  readonly memberId: string;
}

export interface NewestProvenanceOptions {
  readonly memoryId: string;
  readonly teamId: string;
}

export interface PastCallMinutesOptions {
  readonly callId: string;
  readonly entities: ReadonlyArray<string>;
}

export interface OpenCommitment {
  readonly id: string;
  readonly text: string;
}

export interface EchoCitation {
  readonly observedAt: Date;
  readonly permalink: string | null;
  readonly quote: string | null;
  readonly sourceLabel: string;
}

export interface PastCallDetails {
  readonly callId: string;
  readonly minutes: number;
  readonly postId: string;
  readonly startedAt: Date;
  readonly teamSlug: string;
  readonly timeZone: string | undefined;
  readonly title: string | null;
  readonly aiGeneratedTitle: string | null;
}

export interface EchoGateReads {
  readonly memoryReach: (teamId: string) => Effect.Effect<LiveMemoryReach>;
  readonly confirmEntities: (
    options: ConfirmEchoEntitiesOptions,
  ) => Effect.Effect<ReadonlyArray<string>>;
  readonly retrieveMemories: (
    options: RetrieveEchoMemoriesOptions,
  ) => Effect.Effect<ReadonlyArray<RetrievedMemory>>;
  readonly searchPastCalls: (
    options: SearchPastCallsOptions,
  ) => Effect.Effect<ReadonlyArray<CallHit>>;
  readonly openCommitmentsFor: (
    options: OpenCommitmentsForOptions,
  ) => Effect.Effect<ReadonlyArray<OpenCommitment>>;
  readonly newestProvenance: (
    options: NewestProvenanceOptions,
  ) => Effect.Effect<Option.Option<EchoCitation>>;
  readonly pastCallMinutes: (
    options: PastCallMinutesOptions,
  ) => Effect.Effect<Option.Option<PastCallDetails>>;
}

interface OpenCommitmentsQueryOptions {
  readonly memberId: string;
  readonly organizationId: string;
  readonly scopes: ReadonlyArray<MemoryScope>;
}

const openCommitmentsQuery = Effect.fn("calls.live.echoReads.openCommitments")(function* ({
  memberId,
  organizationId,
  scopes,
}: OpenCommitmentsQueryOptions) {
  const db = yield* PrismaService;

  const now = new Date(yield* Clock.currentTimeMillis);

  return yield* db.agentMemory.findMany({
    where: {
      organizationId,
      scopeKey: { in: Array.map(scopes, scopeKey) },
      kind: "commitment",
      aboutMemberId: memberId,
      keptAt: null,
      ...AGENT_MEMORY_CURRENT_WHERE,
      OR: [{ validUntil: null }, { validUntil: { gt: now } }],
    },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: ECHO_MEMORY_LIMIT,
    select: { id: true, text: true },
  });
});

interface NewestProvenanceQueryOptions {
  readonly memoryId: string;
  readonly circleIds: ReadonlyArray<string>;
}

const newestProvenanceQuery = Effect.fn("calls.live.echoReads.newestProvenance")(function* ({
  memoryId,
  circleIds,
}: NewestProvenanceQueryOptions) {
  const db = yield* PrismaService;

  const readable = { teamId: { in: [...circleIds] } };
  const link = yield* db.agentMemoryProvenance.findFirst({
    where: {
      memoryId,
      conversationId: null,
      OR: [{ postId: null, callId: null }, { post: readable }, { call: readable }],
    },
    orderBy: { createdAt: "desc" },
    select: MEMORY_SOURCE_LINK_SELECT,
  });

  return Option.map(
    Option.fromNullable(link),
    (row): EchoCitation => ({
      observedAt: row.observedAt,
      permalink: Option.getOrNull(memorySourcePermalink(row)),
      quote: row.quote,
      sourceLabel: memorySourceLabel(row),
    }),
  );
});

const pastCallMinutesQuery = Effect.fn("calls.live.echoReads.pastCallMinutes")(function* ({
  callId,
  entities,
}: PastCallMinutesOptions) {
  const db = yield* PrismaService;

  if (entities.length === 0) return Option.none<PastCallDetails>();

  const found = yield* db.call
    .findUnique({
      where: { id: callId },
      select: {
        id: true,
        title: true,
        postId: true,
        startedAt: true,
        createdAt: true,
        timeZone: true,
        transcriptVersion: true,
        summaryTranscriptVersion: true,
        createdBy: { select: { timeZone: true } },
        post: { select: { aiGeneratedTitle: true, team: { select: { slug: true } } } },
      },
    })
    .pipe(
      Effect.map((row) =>
        Option.flatMap(Option.fromNullable(row), ({ postId, post, ...rest }) =>
          Option.map(
            Option.all({ postId: Option.fromNullable(postId), post: Option.fromNullable(post) }),
            (scope) => ({ ...rest, ...scope }),
          ),
        ),
      ),
    );

  if (Option.isNone(found)) return Option.none<PastCallDetails>();

  const call = found.value;
  const segments = yield* db.callTranscriptSegment.findMany({
    where: {
      callId,
      transcriptVersion: call.summaryTranscriptVersion ?? call.transcriptVersion,
      OR: entities.map((name) => ({ text: { contains: name, mode: "insensitive" as const } })),
    },
    select: { startMs: true, endMs: true },
  });
  const spokenMs = Array.reduce(
    segments,
    0,
    (total, { endMs, startMs }) => total + Math.max(0, endMs - startMs),
  );
  const minutes = Math.round(spokenMs / MILLIS_PER_MINUTE);

  return Option.liftPredicate(
    {
      callId: call.id,
      minutes: Math.max(1, minutes),
      postId: call.postId,
      startedAt: call.startedAt ?? call.createdAt,
      teamSlug: call.post.team.slug,
      timeZone: call.timeZone ?? call.createdBy.timeZone ?? undefined,
      title: call.title,
      aiGeneratedTitle: call.post.aiGeneratedTitle,
    } satisfies PastCallDetails,
    () => spokenMs > 0,
  );
});

export const echoGateReadsLive = Effect.gen(function* () {
  const context = yield* Effect.context<AgentMemory | MeilisearchService | PrismaService>();
  const reaches = yield* liveMemoryReachCache;

  const bestEffort =
    <F>(label: string, fallback: () => F) =>
    <A, E, R extends AgentMemory | MeilisearchService | PrismaService>(
      effect: Effect.Effect<A, E, R>,
    ) =>
      effect.pipe(
        Effect.provide(context),
        Effect.catchAllCause((cause) =>
          Effect.logWarning(`Could not read ${label} for a live echo`, cause).pipe(
            Effect.as(fallback()),
          ),
        ),
      );

  const memoryReach = (teamId: string) => reaches.get(teamId);

  return {
    memoryReach,
    confirmEntities: ({ nameForms, text, ...circle }) =>
      memoryReach(circle.teamId).pipe(
        Effect.flatMap((reach) =>
          confirmQueryEntities({
            entityIndex: false,
            nameForms,
            names: queryEntityCandidates(text),
            organizationId: circle.organizationId,
            scopes: liveReadableScopes(circle, reach),
          }),
        ),
        bestEffort("entities", () => Array.empty<string>()),
      ),
    retrieveMemories: ({ entities, query, subject, ...circle }) =>
      memoryReach(circle.teamId).pipe(
        Effect.flatMap((reach) =>
          retrieveCircleFirst({
            confirmedEntities: entities,
            entityIndex: false,
            excludeKept: true,
            keywordOnly: true,
            limit: ECHO_MEMORY_LIMIT,
            query,
            ownScopes: liveOwnScopes(circle, reach),
            publicScopes: reach.publicScopes,
            subject,
          }),
        ),
        bestEffort("memories", () => Array.empty<RetrievedMemory>()),
      ),
    searchPastCalls: ({ callId, organizationId, query, teamId }) =>
      searchCalls({
        access: { circleIds: [teamId], orgId: organizationId },
        keywordOnly: true,
        limit: ECHO_PAST_CALL_LIMIT + 1,
        query,
      }).pipe(
        Effect.map((hits) =>
          pipe(
            hits,
            Array.filter((hit) => hit.callId !== callId),
            Array.take(ECHO_PAST_CALL_LIMIT),
          ),
        ),
        bestEffort("past calls", () => Array.empty<CallHit>()),
      ),
    openCommitmentsFor: ({ memberId, ...circle }) =>
      memoryReach(circle.teamId).pipe(
        Effect.flatMap((reach) =>
          openCommitmentsQuery({
            memberId,
            organizationId: circle.organizationId,
            scopes: liveOwnScopes(circle, reach),
          }),
        ),
        bestEffort("open commitments", () => Array.empty<OpenCommitment>()),
      ),
    newestProvenance: ({ memoryId, teamId }) =>
      memoryReach(teamId).pipe(
        Effect.flatMap((reach) =>
          newestProvenanceQuery({ memoryId, circleIds: liveReadableCircleIds(teamId, reach) }),
        ),
        bestEffort("a memory source", () => Option.none<EchoCitation>()),
      ),
    pastCallMinutes: (options) =>
      pastCallMinutesQuery(options).pipe(
        bestEffort("past call minutes", () => Option.none<PastCallDetails>()),
      ),
  } satisfies EchoGateReads;
});
