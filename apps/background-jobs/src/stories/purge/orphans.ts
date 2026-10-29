import type { CitationKey, OrphanSweepState } from "./types.ts";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { Array, Clock, Duration, Effect, HashSet, Option, Record, Schema } from "effect";
import { tryRedis } from "#lib/notifications/redis";
import { StoryEvidenceRefSchema } from "#stories/jobs/contract";
import { StoryScheduling } from "#stories/scheduling";
import { orphanedRefs } from "./live.ts";
import { normalizeEvidenceRefs } from "./refs.ts";

export const STORY_ORPHAN_PAGE_SIZE = 500;

export const STORY_ORPHAN_PAGES_PER_RUN = 40;

export const STORY_ORPHAN_RESTART_BUCKET = Duration.minutes(15);

const ORPHAN_CURSOR_KEY = "reintersect::stories::citation-orphans::cursor";

const CitationKeySchema = Schema.Struct({
  storyId: Schema.String,
  blockId: Schema.String,
  refKind: Schema.String,
  refId: Schema.String,
});

const CitationRowsSchema = Schema.Array(
  Schema.Struct({ ...CitationKeySchema.fields, organizationId: Schema.String }),
);

const keysetAfter = (after: Option.Option<CitationKey>) =>
  Option.match(after, {
    onNone: () => Prisma.empty,
    onSome: ({ storyId, blockId, refKind, refId }) =>
      Prisma.sql`AND (citation."storyId", citation."blockId", citation."refKind", citation."refId")
        > (${storyId}, ${blockId}, ${refKind}, ${refId})`,
  });

const citationPage = Effect.fn("stories.purge.citationPage")(function* (
  after: Option.Option<CitationKey>,
) {
  const db = yield* PrismaService;

  const rows = yield* db.$queryRaw(Prisma.sql`
    SELECT citation."organizationId", citation."storyId", citation."blockId",
      citation."refKind", citation."refId"
    FROM "StoryCitation" AS citation
    JOIN "StoryDoc" AS doc ON doc."storyId" = citation."storyId"
    WHERE doc."absorbedIntoStoryId" IS NULL
      ${keysetAfter(after)}
    ORDER BY citation."storyId", citation."blockId", citation."refKind", citation."refId"
    LIMIT ${STORY_ORPHAN_PAGE_SIZE}
  `);

  return yield* Schema.decodeUnknown(CitationRowsSchema)(rows).pipe(Effect.orDie);
});

const loadCursor = Effect.map(
  tryRedis((client) => client.get(ORPHAN_CURSOR_KEY)),
  (stored) =>
    Option.flatMap(Option.fromNullable(stored), (json) =>
      Schema.decodeUnknownOption(Schema.parseJson(CitationKeySchema))(json),
    ),
);

const saveCursor = (after: Option.Option<CitationKey>) =>
  Option.match(after, {
    onNone: () => tryRedis((client) => client.del(ORPHAN_CURSOR_KEY)),
    onSome: (key) => tryRedis((client) => client.set(ORPHAN_CURSOR_KEY, JSON.stringify(key))),
  });

const sweepPage = Effect.fn("stories.purge.sweepPage")(function* (
  state: OrphanSweepState,
  restartKey: string,
) {
  const scheduling = yield* StoryScheduling;

  const rows = yield* citationPage(state.after);
  const cited = Array.filterMap(rows, ({ organizationId, refKind, refId }) =>
    Option.map(
      Schema.decodeUnknownOption(StoryEvidenceRefSchema)({ kind: refKind, id: refId }),
      (ref) => ({ organizationId, ref }),
    ),
  );
  const orphans = yield* orphanedRefs(normalizeEvidenceRefs(Array.map(cited, ({ ref }) => ref)));
  const orphanKeys = HashSet.fromIterable(Array.map(orphans, ({ kind, id }) => `${kind}:${id}`));
  const byOrganization = Record.toEntries(
    Array.groupBy(
      Array.filter(cited, ({ ref }) => HashSet.has(orphanKeys, `${ref.kind}:${ref.id}`)),
      ({ organizationId }) => organizationId,
    ),
  );

  yield* Effect.forEach(
    byOrganization,
    ([organizationId, entries]) =>
      scheduling.requestEvidencePurge({
        organizationId,
        refs: Array.map(entries, ({ ref }) => ref),
        restartKey,
      }),
    { discard: true },
  );

  const next: OrphanSweepState = {
    after: Option.orElse(
      Option.map(Array.last(rows), ({ storyId, blockId, refKind, refId }) => ({
        storyId,
        blockId,
        refKind,
        refId,
      })),
      () => state.after,
    ),
    pages: state.pages + 1,
    orphans: state.orphans + orphans.length,
    done: rows.length < STORY_ORPHAN_PAGE_SIZE,
  };

  return next;
});

export const sweepCitationOrphans = Effect.gen(function* () {
  const nowMs = yield* Clock.currentTimeMillis;

  const restartKey = `orphans-${Math.floor(nowMs / Duration.toMillis(STORY_ORPHAN_RESTART_BUCKET))}`;
  const start: OrphanSweepState = {
    after: yield* loadCursor,
    pages: 0,
    orphans: 0,
    done: false,
  };
  const swept = yield* Effect.iterate(start, {
    while: ({ pages, done }) => !done && pages < STORY_ORPHAN_PAGES_PER_RUN,
    body: (state) => sweepPage(state, restartKey),
  });

  yield* saveCursor(swept.done ? Option.none() : swept.after);
  yield* Effect.annotateCurrentSpan({
    "stories.purge.orphan_pages": swept.pages,
    "stories.purge.orphans": swept.orphans,
    "stories.purge.orphan_sweep_wrapped": swept.done,
  });
});
