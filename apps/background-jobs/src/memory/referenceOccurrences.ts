import type { ConnectorResourceProviderValue } from "@reintersect/effect/schema";
import type { MessageReferences } from "#memory/referenceExtraction";
import { PrismaService } from "@reintersect/database";
import { enqueueIntegrationReferenceEvents } from "@reintersect/effect/services";
import { logAndIgnoreFailure } from "@reintersect/effect/utils";
import { Array, Data, Effect, HashMap, HashSet, Option, pipe } from "effect";
import { referenceContextHostKey } from "#exports/memorySync";
import { SearchSyncScheduler } from "#services/searchSync";

interface OccurrenceKeyFields {
  readonly externalRef: string;
  readonly sourceId: string;
  readonly sourceKind: string;
}

const occurrenceKey = ({ externalRef, sourceId, sourceKind }: OccurrenceKeyFields) =>
  Data.struct({ externalRef, sourceId, sourceKind });

interface ProvidedOccurrence extends OccurrenceKeyFields {
  readonly provider: ConnectorResourceProviderValue;
}

const integrationOccurrences = (rows: ReadonlyArray<ProvidedOccurrence>) =>
  Array.filterMap(rows, ({ externalRef, provider, sourceId, sourceKind }) =>
    Option.liftPredicate(
      { externalRef, replyId: sourceKind === "reply" ? sourceId : null },
      () => provider === "Integration",
    ),
  );

export interface BlockOccurrence {
  readonly commentId: string | null;
  readonly externalRef: string;
  readonly provider: ConnectorResourceProviderValue;
}

export type HistoricalSources = HashMap.HashMap<string, Date>;

const datedAt = (historicalAt: HistoricalSources, sourceId: string) =>
  Option.match(HashMap.get(historicalAt, sourceId), {
    onNone: () => ({}),
    onSome: (createdAt) => ({ createdAt }),
  });

export interface ReplacePostOccurrencesOptions {
  readonly messages: ReadonlyArray<MessageReferences>;
  readonly organizationId: string;
  readonly postId: string;
  readonly teamId: string;
  readonly historicalAt?: HistoricalSources;
}

export const replacePostOccurrences = Effect.fn("memory.referenceOccurrences.replace")(function* ({
  messages,
  organizationId,
  postId,
  teamId,
  historicalAt = HashMap.empty<string, Date>(),
}: ReplacePostOccurrencesOptions) {
  const db = yield* PrismaService;

  const current = Array.flatMap(messages, ({ authorMemberId, references, sourceId, sourceKind }) =>
    Array.map(references, ({ form, link, position }) => ({
      authorMemberId,
      externalRef: link.externalRef,
      form,
      position,
      provider: link.provider,
      replyId: sourceKind === "reply" ? sourceId : null,
      sourceId,
      sourceKind,
    })),
  );
  const currentKeys = HashSet.fromIterable(Array.map(current, occurrenceKey));
  const live = ({ sourceId }: Pick<OccurrenceKeyFields, "sourceId">) =>
    !HashMap.has(historicalAt, sourceId);

  const { added, removed } = yield* db.$transaction(
    Effect.gen(function* () {
      const stored = yield* db.referenceOccurrence.findMany({
        where: { postId, sourceKind: { in: ["post", "reply"] } },
        select: {
          id: true,
          externalRef: true,
          provider: true,
          sourceId: true,
          sourceKind: true,
          reply: { select: { postId: true } },
        },
      });

      yield* Effect.forEach(
        current,
        ({
          authorMemberId,
          externalRef,
          form,
          position,
          provider,
          replyId,
          sourceId,
          sourceKind,
        }) =>
          db.referenceOccurrence.upsert({
            where: { sourceKind_sourceId_externalRef: { sourceKind, sourceId, externalRef } },
            create: {
              organizationId,
              provider,
              externalRef,
              sourceKind,
              sourceId,
              postId,
              replyId,
              teamId,
              authorMemberId,
              form,
              position,
              ...datedAt(historicalAt, sourceId),
            },
            update: {
              provider,
              postId,
              replyId,
              teamId,
              authorMemberId,
              form,
              position,
              ...datedAt(historicalAt, sourceId),
            },
          }),
        { discard: true },
      );

      const storedKeys = HashSet.fromIterable(Array.map(stored, occurrenceKey));
      const fresh = Array.filter(current, (row) => !HashSet.has(storedKeys, occurrenceKey(row)));
      const gone = Array.filter(
        stored,
        (row) =>
          !HashSet.has(currentKeys, occurrenceKey(row)) &&
          (row.sourceKind === "post" || row.reply?.postId === postId),
      );

      yield* db.referenceOccurrence.deleteMany({
        where: {
          id: { in: Array.map(gone, ({ id }) => id) },
          postId,
          OR: [{ sourceKind: "post" }, { reply: { is: { postId } } }],
        },
      });
      yield* enqueueIntegrationReferenceEvents({
        organizationId,
        conversationId: postId,
        created: integrationOccurrences(Array.filter(fresh, live)),
        removed: integrationOccurrences(Array.filter(gone, live)),
      });

      return { added: fresh, removed: gone };
    }),
  );

  const changedWebRefs = pipe(
    [...added, ...removed],
    Array.filter(({ provider }) => provider === "Web"),
    Array.map(({ externalRef }) => externalRef),
    Array.dedupe,
  );
  const blocks = Array.filterMap(current, ({ externalRef, form, provider, replyId }) =>
    form === "block"
      ? Option.some<BlockOccurrence>({ commentId: replyId, externalRef, provider })
      : Option.none(),
  );

  yield* Effect.annotateCurrentSpan({
    "reference.historical_sources": HashMap.size(historicalAt),
    "reference.occurrences": current.length,
    "reference.occurrences.added": added.length,
    "reference.occurrences.removed": removed.length,
    "reference.blocks": blocks.length,
    "reference.web_changed": changedWebRefs.length,
  });

  return { blocks, changedWebRefs };
});

export interface HistoricalOnlyRefsOptions {
  readonly postId: string;
  readonly historicalAt: HistoricalSources;
}

export const loadHistoricalOnlyRefs = Effect.fn("memory.referenceOccurrences.historicalOnly")(
  function* ({ postId, historicalAt }: HistoricalOnlyRefsOptions) {
    const db = yield* PrismaService;

    const stored = yield* db.referenceOccurrence.findMany({
      where: { postId, sourceKind: { in: ["post", "reply"] } },
      select: {
        externalRef: true,
        sourceId: true,
        sourceKind: true,
        reply: { select: { chatArchiveMessage: { select: { id: true } } } },
      },
    });
    const [live, historical] = Array.partition(stored, ({ reply, sourceId, sourceKind }) =>
      sourceKind === "post"
        ? HashMap.has(historicalAt, sourceId)
        : Option.isSome(Option.fromNullable(reply?.chatArchiveMessage)),
    );
    const refsOf = (rows: ReadonlyArray<{ readonly externalRef: string }>) =>
      HashSet.fromIterable(Array.map(rows, ({ externalRef }) => externalRef));

    return HashSet.difference(refsOf(historical), refsOf(live));
  },
);

export interface PruneReferenceContextsOptions {
  readonly blocks: ReadonlyArray<BlockOccurrence>;
  readonly postId: string;
  readonly hostKeys: ReadonlyArray<string>;
}

export const pruneReferenceContexts = Effect.fn("memory.referenceOccurrences.pruneContexts")(
  function* ({ blocks, postId, hostKeys }: PruneReferenceContextsOptions) {
    const db = yield* PrismaService;

    const kept = HashSet.fromIterable(
      Array.map(blocks, ({ commentId, externalRef }) =>
        Data.struct({ externalRef, hostKey: referenceContextHostKey(commentId) }),
      ),
    );
    const contexts = yield* db.referenceContext.findMany({
      where: { postId, hostKey: { in: [...hostKeys] } },
      select: { id: true, externalRef: true, hostKey: true },
    });
    const stale = Array.filterMap(contexts, ({ externalRef, hostKey, id }) =>
      HashSet.has(kept, Data.struct({ externalRef, hostKey })) ? Option.none() : Option.some(id),
    );

    yield* Effect.annotateCurrentSpan("reference.contexts.removed", stale.length);

    if (Array.isEmptyReadonlyArray(stale)) return;

    yield* db.referenceContext.deleteMany({ where: { id: { in: stale } } });
  },
);

export interface AfterPostReferencesBoundOptions {
  readonly externalRefs: ReadonlyArray<string>;
  readonly organizationId: string;
}

export const afterPostReferencesBound = Effect.fn("memory.referenceOccurrences.afterBound")(
  function* ({ externalRefs, organizationId }: AfterPostReferencesBoundOptions) {
    const searchSync = yield* SearchSyncScheduler;

    yield* Effect.annotateCurrentSpan("reference.web_changed", externalRefs.length);
    yield* Effect.forEach(
      externalRefs,
      (externalRef) =>
        searchSync.scheduleLinkSync({ externalRef, organizationId }).pipe(
          logAndIgnoreFailure({
            label: "Could not schedule the link search sync for a post reference",
            context: { organizationId },
          }),
        ),
      { discard: true },
    );
  },
);
