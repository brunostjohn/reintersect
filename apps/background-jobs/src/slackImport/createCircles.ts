import type { CircleOwner } from "#slackImport/createCirclesOwner";
import type { PendingCircle } from "#slackImport/createCirclesSlugs";
import type { CircleChunkContext, CreatedCircle } from "#slackImport/createCirclesSync";
import type { SlackImportRow } from "#slackImport/types";
import { PrismaService } from "@reintersect/database";
import { AnalyticsService } from "@reintersect/effect/services";
import { Array, Clock, Duration, Effect, Option, Schedule } from "effect";
import { MarketingScheduling } from "#services/marketingScheduling";
import { resolveCircleOwner } from "#slackImport/createCirclesOwner";
import { SlackCircleChunkConflict, writeCircleChunk } from "#slackImport/createCirclesRows";
import { collidingSlugCandidates, planCircles } from "#slackImport/createCirclesSlugs";
import { captureCreatedCircles, syncCreatedCircles } from "#slackImport/createCirclesSync";
import { loadActiveImport, transitionTrack } from "#slackImport/runState";
import { SlackImportScheduling } from "#slackImport/scheduling";

export const CREATE_CIRCLES_CHUNK = 25;

const CHUNK_CONFLICT_RETRIES = 3;

const CHUNK_CONFLICT_SCHEDULE = Schedule.exponential(Duration.millis(50)).pipe(
  Schedule.jittered,
  Schedule.intersect(Schedule.recurs(CHUNK_CONFLICT_RETRIES)),
);

interface ConfirmedImport {
  readonly imported: SlackImportRow;
  readonly confirmedAt: Date;
}

const loadPendingCircles = Effect.fn("slackImport.loadPendingCircles")(function* (
  importId: string,
) {
  const db = yield* PrismaService;

  const groups = yield* db.slackImportGroup.findMany({
    where: {
      importId,
      confirmed: true,
      teamId: null,
      createSlug: { not: null },
      import: { status: "active" },
    },
    orderBy: [{ position: "asc" }, { id: "asc" }],
    take: CREATE_CIRCLES_CHUNK,
    select: { id: true, name: true, emoji: true, createSlug: true, createVisibility: true },
  });

  return Array.filterMap(groups, ({ id, name, emoji, createSlug, createVisibility }) =>
    Option.map(
      Option.fromNullable(createSlug),
      (requestedSlug): PendingCircle => ({
        groupId: id,
        name,
        emoji,
        requestedSlug,
        visibility: Option.getOrElse(
          Option.fromNullable(createVisibility),
          () => "private" as const,
        ),
      }),
    ),
  );
});

const createCircleChunk = Effect.fn("slackImport.createCircleChunk")(
  function* ({ importId, orgId, owner }: CircleChunkContext) {
    const db = yield* PrismaService;

    const pending = yield* loadPendingCircles(importId);

    if (!Array.isNonEmptyReadonlyArray(pending)) return 0;

    const taken = yield* db.team.findMany({
      where: { orgId, slug: { in: collidingSlugCandidates(pending) } },
      select: { slug: true },
    });
    const circles = planCircles({
      circles: pending,
      takenSlugs: Array.map(taken, ({ slug }) => slug),
    });
    const createdAt = new Date(yield* Clock.currentTimeMillis);

    yield* writeCircleChunk({ importId, orgId, ownerMemberId: owner.id, createdAt, circles });
    yield* syncCreatedCircles({ importId, orgId, owner, circles });
    yield* captureCreatedCircles({ orgId, owner, circles, createdAt });

    return circles.length;
  },
  Effect.retry({
    schedule: CHUNK_CONFLICT_SCHEDULE,
    while: (error) => error instanceof SlackCircleChunkConflict,
  }),
);

const createPendingCircles = (context: CircleChunkContext) =>
  Effect.iterate(
    { created: 0, done: false },
    {
      while: ({ done }) => !done,
      body: ({ created }) =>
        createCircleChunk(context).pipe(
          Effect.map((count) => ({ created: created + count, done: count === 0 })),
        ),
    },
  ).pipe(Effect.map(({ created }) => created));

interface CompleteCirclesOptions extends ConfirmedImport {
  readonly owner: CircleOwner;
}

const loadCreatedCircles = Effect.fn("slackImport.loadCreatedCircles")(function* (
  importId: string,
) {
  const db = yield* PrismaService;

  const groups = yield* db.slackImportGroup.findMany({
    where: { importId, confirmed: true, createSlug: { not: null }, teamId: { not: null } },
    orderBy: [{ position: "asc" }, { id: "asc" }],
    select: { team: { select: { id: true, name: true, slug: true, visibility: true } } },
  });

  return Array.filterMap(groups, ({ team }) =>
    Option.map(
      Option.fromNullable(team),
      ({ id, name, slug, visibility }): CreatedCircle => ({ teamId: id, name, slug, visibility }),
    ),
  );
});

const completeCircles = Effect.fn("slackImport.completeCircles")(function* ({
  imported,
  confirmedAt,
  owner,
}: CompleteCirclesOptions) {
  const analytics = yield* AnalyticsService;
  const marketing = yield* MarketingScheduling;

  const importId = imported.id;
  const created = yield* loadCreatedCircles(importId);

  yield* syncCreatedCircles({
    importId,
    orgId: imported.organizationId,
    owner,
    circles: created,
  }).pipe(Effect.when(() => Array.isNonEmptyReadonlyArray(created)));

  const completed = yield* transitionTrack({
    importId,
    track: "circles",
    from: ["running"],
    to: "completed",
  });

  if (!completed) return;

  const publicCircles = Array.filter(created, ({ visibility }) => visibility === "public");
  const completedAt = yield* Clock.currentTimeMillis;

  yield* analytics
    .forSubject({ memberId: owner.id, orgId: imported.organizationId, userId: owner.userId })
    .capture("slack_import_circles_created", {
      import_id: importId,
      circles: created.length,
      public_circles: publicCircles.length,
      private_circles: created.length - publicCircles.length,
      duration_ms: Math.max(0, completedAt - confirmedAt.getTime()),
      $insert_id: `slack-import-circles-created-${importId}`,
    });
  yield* marketing
    .scheduleActivation("createdCircle", owner.userId)
    .pipe(Effect.when(() => Array.isNonEmptyReadonlyArray(created)));
});

const createConfirmedCircles = Effect.fn("slackImport.createConfirmedCircles")(function* ({
  imported,
  confirmedAt,
}: ConfirmedImport) {
  const owner = yield* resolveCircleOwner(imported);

  const created = yield* createPendingCircles({
    importId: imported.id,
    orgId: imported.organizationId,
    owner,
  });

  yield* Effect.annotateCurrentSpan({ "slack_import.circles.created": created });
  yield* completeCircles({ imported, confirmedAt, owner });
});

const resumeAfterCircles = Effect.fn("slackImport.resumeAfterCircles")(function* ({
  imported,
  confirmedAt,
}: ConfirmedImport) {
  const db = yield* PrismaService;
  const scheduling = yield* SlackImportScheduling;

  const importId = imported.id;
  const current = yield* loadActiveImport(importId);
  const ready = Option.filter(
    current,
    ({ circlesStatus, optionsConfirmedAt }) =>
      circlesStatus === "completed" && optionsConfirmedAt !== null,
  );

  if (Option.isNone(ready)) return;

  const restartKey = `circles-${confirmedAt.getTime()}`;
  const parts = yield* db.slackImportExportPart.findMany({
    where: { importId, status: "inspected" },
    orderBy: { createdAt: "asc" },
    select: { id: true },
  });

  yield* scheduling
    .extras(importId, { restartKey })
    .pipe(Effect.when(() => ready.value.extrasStatus === "queued"));
  yield* Effect.forEach(parts, ({ id }) => scheduling.messages(id, { restartKey }), {
    discard: true,
  });
});

export const runSlackImportCreateCircles = Effect.fn("slackImport.runCreateCircles")(function* (
  importId: string,
) {
  const active = yield* loadActiveImport(importId);
  const confirmed = Option.flatMap(active, (imported) =>
    Option.map(
      Option.fromNullable(imported.circlesConfirmedAt),
      (confirmedAt): ConfirmedImport => ({ imported, confirmedAt }),
    ),
  );

  if (Option.isNone(confirmed)) return;

  const started = yield* transitionTrack({
    importId,
    track: "circles",
    from: ["queued", "running"],
    to: "running",
  });

  yield* createConfirmedCircles(confirmed.value).pipe(Effect.when(() => started));
  yield* resumeAfterCircles(confirmed.value);
});
