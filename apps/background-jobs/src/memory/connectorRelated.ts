import type { JudgeCandidateKind, JudgedLink } from "#memory/postLinkJudge";
import type { EntityOverlapCandidate, SharedMemoryCandidate } from "#memory/postLinkScoring";
import type { PostLinkSourcePost } from "#memory/postLinks";
import { AGENT_MEMORY_CURRENT_WHERE, PrismaService } from "@reintersect/database";
import { connectorProviderOfRef, isIntegrationProvider } from "@reintersect/effect/schema";
import { convertToPlainText } from "@reintersect/tiptap/server";
import { Array, Effect, HashSet, Match, Option, pipe, Record } from "effect";
import { excerptFor, judgePostLinks } from "#memory/postLinkJudge";
import { entityDocumentFrequencyCap, scoreMemoryLinks } from "#memory/postLinkScoring";

const SOURCE_MEMORY_LIMIT = 100;

const SHARED_PROVENANCE_LIMIT = 500;

const POST_ENTITY_LIMIT = 40;

const ENTITY_ROW_LIMIT = 2000;

const RELATED_CANDIDATE_LIMIT = 10;

export const RELATED_RESOURCE_LIMIT = 3;

const integrationProviderOfRef = (externalRef: string) =>
  Option.filter(connectorProviderOfRef(externalRef), isIntegrationProvider);

const connectorCandidateKind = (externalRef: string): JudgeCandidateKind =>
  Option.match(integrationProviderOfRef(externalRef), {
    onNone: () => "conversation" as const,
    onSome: (provider) =>
      Match.value(provider).pipe(
        Match.when("Github", () => "pull request" as const),
        Match.when("Linear", () => "issue" as const),
        Match.when("Granola", () => "meeting notes" as const),
        Match.exhaustive,
      ),
  });

const readableMemories = (teamId: string) => ({
  ...AGENT_MEMORY_CURRENT_WHERE,
  OR: [
    { scopeKind: "workspace" as const },
    { scopeKind: "repository" as const, repositoryAvailable: true },
    { scopeKind: "circle" as const, teamId },
  ],
});

interface ConnectorRelatedOptions {
  readonly organizationId: string;
  readonly postId: string;
  readonly teamId: string;
}

interface EntityProvenanceRow<Provenance> {
  readonly normalizedName: string;
  readonly memory: { readonly provenance: ReadonlyArray<Provenance> };
}

export const groupByEntity = <Provenance>(
  rows: ReadonlyArray<EntityProvenanceRow<Provenance>>,
  key: (row: Provenance) => string | null,
) =>
  pipe(
    rows,
    Array.flatMap(({ memory, normalizedName }) =>
      Array.filterMap(memory.provenance, (row) =>
        Option.map(Option.fromNullable(key(row)), (value) => ({ normalizedName, value })),
      ),
    ),
    Array.groupBy(({ normalizedName }) => normalizedName),
    Record.map((entries) => HashSet.fromIterable(Array.map(entries, ({ value }) => value))),
  );

const countByRef = (entries: ReadonlyArray<{ readonly externalRef: string }>) =>
  pipe(
    entries,
    Array.groupBy(({ externalRef }) => externalRef),
    Record.map((rows) => rows.length),
  );

const sharedMemoryRefs = Effect.fn("memory.connectorRelated.sharedMemories")(function* ({
  organizationId,
  postId,
  teamId,
}: ConnectorRelatedOptions) {
  const db = yield* PrismaService;

  const source = yield* db.agentMemoryProvenance.findMany({
    where: { postId, memory: { organizationId, ...readableMemories(teamId) } },
    select: { memoryId: true },
    distinct: ["memoryId"],
    orderBy: { memoryId: "asc" },
    take: SOURCE_MEMORY_LIMIT,
  });

  const memoryIds = Array.map(source, ({ memoryId }) => memoryId);

  if (Array.isEmptyReadonlyArray(memoryIds)) return Array.empty<SharedMemoryCandidate>();

  const shared = yield* db.agentMemoryProvenance.findMany({
    where: { memoryId: { in: memoryIds }, externalRef: { not: null } },
    select: { memoryId: true, externalRef: true },
    orderBy: [{ memoryId: "asc" }, { externalRef: "asc" }],
    take: SHARED_PROVENANCE_LIMIT,
  });

  return pipe(
    shared,
    Array.filterMap(({ externalRef, memoryId }) =>
      Option.map(Option.fromNullable(externalRef), (ref) => ({ memoryId, externalRef: ref })),
    ),
    Array.dedupeWith(
      (left, right) => left.memoryId === right.memoryId && left.externalRef === right.externalRef,
    ),
    countByRef,
    Record.toEntries,
    Array.map(([externalRef, count]) => ({ count, postId: externalRef })),
  );
});

const entityOverlapRefs = Effect.fn("memory.connectorRelated.entityOverlaps")(function* ({
  organizationId,
  postId,
  teamId,
}: ConnectorRelatedOptions) {
  const db = yield* PrismaService;

  const source = yield* db.agentMemoryEntity.findMany({
    where: {
      organizationId,
      memory: { ...readableMemories(teamId), provenance: { some: { postId } } },
    },
    select: { normalizedName: true },
    distinct: ["normalizedName"],
    orderBy: { normalizedName: "asc" },
    take: POST_ENTITY_LIMIT,
  });

  const sourceNames = Array.map(source, ({ normalizedName }) => normalizedName);

  if (Array.isEmptyReadonlyArray(sourceNames)) {
    return { overlaps: Array.empty<EntityOverlapCandidate>(), sourceEntityCount: 0 };
  }

  const memoryBearingPosts = yield* db.teamMessageBoardPost.count({
    where: { team: { orgId: organizationId }, agentMemoryProvenance: { some: {} } },
  });
  const rows = yield* db.agentMemoryEntity.findMany({
    where: {
      organizationId,
      normalizedName: { in: sourceNames },
      memory: readableMemories(teamId),
    },
    select: {
      normalizedName: true,
      memory: { select: { provenance: { select: { externalRef: true, postId: true } } } },
    },
    orderBy: { normalizedName: "asc" },
    take: ENTITY_ROW_LIMIT,
  });

  const cap = entityDocumentFrequencyCap(memoryBearingPosts);
  const distinctive = pipe(
    groupByEntity(rows, ({ postId: owner }) => owner),
    Record.filter((posts) => HashSet.size(posts) <= cap),
  );
  const shared = pipe(
    groupByEntity(rows, ({ externalRef }) => externalRef),
    Record.filter((_refs, normalizedName) => Record.has(distinctive, normalizedName)),
    Record.toEntries,
    Array.flatMap(([normalizedName, refs]) =>
      Array.map(Array.fromIterable(refs), (externalRef) => ({ externalRef, normalizedName })),
    ),
    Array.groupBy(({ externalRef }) => externalRef),
    Record.map((entries) =>
      Array.dedupe(Array.map(entries, ({ normalizedName }) => normalizedName)),
    ),
  );

  return {
    overlaps: Array.map(Record.toEntries(shared), ([externalRef, sharedEntities]) => ({
      entityCount: sharedEntities.length,
      postId: externalRef,
      sharedEntities,
    })),
    sourceEntityCount: Record.size(distinctive),
  };
});

interface RelatedRecord {
  readonly description: string;
  readonly externalRef: string;
  readonly score: number;
  readonly title: string;
}

const relatedCandidates = Effect.fn("memory.connectorRelated.candidates")(function* (
  options: ConnectorRelatedOptions,
) {
  const db = yield* PrismaService;

  const sharedMemories = yield* sharedMemoryRefs(options);
  const { overlaps, sourceEntityCount } = yield* entityOverlapRefs(options);
  const scored = scoreMemoryLinks({ entityOverlaps: overlaps, sharedMemories, sourceEntityCount });

  if (Array.isEmptyReadonlyArray(scored)) return Array.empty<RelatedRecord>();

  const taken = yield* db.postResource.findMany({
    where: { postId: options.postId },
    select: { externalRef: true, boundBy: true, dismissedAt: true },
  });
  const kept = HashSet.fromIterable(
    pipe(
      taken,
      Array.filter(({ boundBy, dismissedAt }) => dismissedAt !== null || boundBy !== "related"),
      Array.map(({ externalRef }) => externalRef),
    ),
  );
  const refs = pipe(
    scored,
    Array.filter(({ postId: externalRef }) => !HashSet.has(kept, externalRef)),
    Array.filter(({ postId: externalRef }) => Option.isSome(integrationProviderOfRef(externalRef))),
    Array.take(RELATED_CANDIDATE_LIMIT),
  );

  if (Array.isEmptyReadonlyArray(refs)) return Array.empty<RelatedRecord>();

  const records = yield* db.connectorResource.findMany({
    where: {
      organizationId: options.organizationId,
      externalRef: { in: Array.map(refs, ({ postId: externalRef }) => externalRef) },
      syncedAt: { not: null },
    },
    select: { description: true, externalRef: true, title: true },
  });
  const byRef = Record.fromIterableWith(records, (record) => [record.externalRef, record] as const);

  return Array.filterMap(refs, ({ postId: externalRef, score }) =>
    Option.map(Record.get(byRef, externalRef), (record) => ({
      description: record.description,
      externalRef,
      score,
      title: record.title,
    })),
  );
});

interface ReplaceRelatedOptions {
  readonly links: ReadonlyArray<JudgedLink>;
  readonly organizationId: string;
  readonly postId: string;
}

const replaceRelatedResources = Effect.fn("memory.connectorRelated.replace")(function* ({
  links,
  organizationId,
  postId,
}: ReplaceRelatedOptions) {
  const db = yield* PrismaService;

  yield* db.$transaction(
    Effect.gen(function* () {
      yield* db.postResource.deleteMany({
        where: { postId, boundBy: "related", dismissedAt: null },
      });

      const fresh = Array.filterMap(links, ({ postId: externalRef, reason, score }) =>
        Option.map(integrationProviderOfRef(externalRef), (provider) => ({
          organizationId,
          postId,
          provider,
          externalRef,
          boundBy: "related" as const,
          reason,
          score,
        })),
      );

      if (Array.isEmptyReadonlyArray(fresh)) return;

      yield* db.postResource.createMany({ data: fresh, skipDuplicates: true });
    }),
  );
});

export const clearRelatedResources = Effect.fn("memory.connectorRelated.clear")(
  (post: PostLinkSourcePost) =>
    replaceRelatedResources({ links: [], organizationId: post.team.orgId, postId: post.id }),
);

export const bindRelatedResources = Effect.fn("memory.connectorRelated.bind")(function* (
  post: PostLinkSourcePost,
) {
  const organizationId = post.team.orgId;
  const candidates = yield* relatedCandidates({
    organizationId,
    postId: post.id,
    teamId: post.teamId,
  });

  if (Array.isEmptyReadonlyArray(candidates)) return yield* clearRelatedResources(post);

  const title = excerptFor(yield* convertToPlainText("title", post.title));
  const body = excerptFor(yield* convertToPlainText("posts", post.content));
  const judged = yield* judgePostLinks({
    candidates: Array.map(
      candidates,
      ({ description, externalRef, score, title: recordTitle }) => ({
        excerpt: excerptFor(description),
        kind: connectorCandidateKind(externalRef),
        postId: externalRef,
        score,
        title: excerptFor(recordTitle),
      }),
    ),
    limit: RELATED_RESOURCE_LIMIT,
    source: { excerpt: body, postId: post.id, title },
  });

  yield* Option.match(judged, {
    onNone: () =>
      Effect.logWarning("Kept the related resources from the last run", { postId: post.id }),
    onSome: (links) => replaceRelatedResources({ links, organizationId, postId: post.id }),
  });
});
