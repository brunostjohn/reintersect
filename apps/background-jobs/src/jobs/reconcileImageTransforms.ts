import type { ReconcileCursor, ReconcileGroup, ScheduleEntityTransformsOptions } from "./types";
import { PrismaService } from "@reintersect/database";
import { LADDER_REVISION, TRANSFORMABLE_MIME_TYPES } from "@reintersect/effect/imageVariants";
import { Array, Effect, Number, Option, pipe, Schema } from "effect";
import { knownCdnPrefixes } from "#assets/cdnPrefixes";
import { enqueueCustomEmojiCaptionBackfill } from "#jobs/customEmojiCaptionBackfill";
import { createJob } from "#lib/jobs/index";
import { ImageTransformScheduler } from "#services/imageTransformScheduling";

const RECONCILE_BATCH_SIZE = 500;
const SCHEDULE_CONCURRENCY = 10;

export const RECONCILE_DRAIN_REQUEST = {
  payload: { drain: true },
  deduplication: { id: "reconcile-image-transforms:drain" },
} as const;

const PAGED_FILE_NAME_SUFFIXES = [".pdf", ".pages", ".numbers", ".key"];

const IWORK_MIME_TYPE_PREFIX = "application/vnd.apple.";

export const TRANSFORMABLE_UPLOAD_WHERE = {
  status: "Uploaded" as const,
  OR: [
    { mimeType: { in: [...TRANSFORMABLE_MIME_TYPES], mode: "insensitive" as const } },
    { mimeType: { startsWith: IWORK_MIME_TYPE_PREFIX, mode: "insensitive" as const } },
    ...Array.map(PAGED_FILE_NAME_SUFFIXES, (suffix) => ({
      fileName: { endsWith: suffix, mode: "insensitive" as const },
    })),
    { mimeType: { startsWith: "video/" }, videoAsset: { status: "Ready" as const } },
  ],
};

export const unstampedEntityImageWheres = (cdnPrefixes: ReadonlyArray<string>) => {
  const filters = [
    { not: { startsWith: "http" } },
    ...Array.map(cdnPrefixes, (prefix) => ({ startsWith: prefix })),
  ];

  return {
    memberBanners: {
      bannerTransformedAt: null,
      bannerImage: { not: null },
      OR: Array.map(filters, (bannerImage) => ({ bannerImage })),
    },
    appStreams: {
      avatarTransformedAt: null,
      avatarKey: { not: null },
      OR: Array.map(filters, (avatarKey) => ({ avatarKey })),
    },
    apps: {
      iconTransformedAt: null,
      iconAssetId: { not: null },
      OR: Array.map(filters, (iconAssetId) => ({ iconAssetId })),
    },
    orgs: {
      imageTransformedAt: null,
      logo: { not: null },
      OR: Array.map(filters, (logo) => ({ logo })),
    },
    teams: {
      imageTransformedAt: null,
      image: { not: null },
      OR: Array.map(filters, (image) => ({ image })),
    },
    users: {
      imageTransformedAt: null,
      image: { not: null },
      OR: Array.map(filters, (image) => ({ image })),
    },
    customEmojis: {
      imageTransformedAt: null,
      OR: Array.map(filters, (image) => ({ image })),
    },
  };
};

const afterCursor = (drain: Option.Option<ReconcileCursor>, group: ReconcileGroup) =>
  pipe(
    drain,
    Option.flatMapNullable((cursor) => cursor[group]),
    Option.match({ onNone: () => ({}), onSome: (id) => ({ id: { gt: id } }) }),
  );

const pageOrder = <Nightly>(drain: Option.Option<ReconcileCursor>, nightly: Nightly) =>
  Option.match(drain, { onNone: () => nightly, onSome: () => ({ id: "asc" as const }) });

const advanceCursor = (
  cursor: ReconcileCursor,
  group: ReconcileGroup,
  rows: ReadonlyArray<{ readonly id: string }>,
) =>
  Option.match(Array.last(rows), {
    onNone: () => cursor,
    onSome: ({ id }) => ({ ...cursor, [group]: id }),
  });

const scheduleFileTransforms = Effect.fn("ReconcileImageTransformsJob.files")(function* (
  drain: Option.Option<ReconcileCursor>,
) {
  const db = yield* PrismaService;
  const scheduler = yield* ImageTransformScheduler;

  const files = yield* db.fileUpload.findMany({
    where: {
      ...TRANSFORMABLE_UPLOAD_WHERE,
      transformRevision: { lt: LADDER_REVISION },
      ...afterCursor(drain, "files"),
    },
    orderBy: pageOrder(drain, { updatedAt: "asc" as const }),
    select: { id: true },
    take: RECONCILE_BATCH_SIZE,
  });
  yield* Effect.forEach(
    files,
    ({ id }) => scheduler.scheduleTransform({ _tag: "file", fileUploadId: id }),
    { concurrency: SCHEDULE_CONCURRENCY, discard: true },
  );

  return files;
});

const scheduleEntityTransforms = Effect.fn("ReconcileImageTransformsJob.scheduleEntities")(
  function* ({ entities, kind }: ScheduleEntityTransformsOptions) {
    const scheduler = yield* ImageTransformScheduler;

    yield* Effect.forEach(
      entities,
      ({ id, image }) => scheduler.scheduleTransform({ _tag: kind, id }, image ?? undefined),
      { concurrency: SCHEDULE_CONCURRENCY, discard: true },
    );

    return entities.length;
  },
);

interface LoadUnstampedEntitiesOptions {
  readonly cdnPrefixes: ReadonlyArray<string>;
  readonly drain: Option.Option<ReconcileCursor>;
}

const loadUnstampedEntities = Effect.fn("ReconcileImageTransformsJob.loadEntities")(function* ({
  cdnPrefixes,
  drain,
}: LoadUnstampedEntitiesOptions) {
  const db = yield* PrismaService;

  const wheres = unstampedEntityImageWheres(cdnPrefixes);

  return yield* Effect.all({
    memberBanners: db.memberProfile
      .findMany({
        where: {
          ...wheres.memberBanners,
          memberId: pipe(
            drain,
            Option.flatMapNullable((cursor) => cursor.memberBanners),
            Option.match({ onNone: () => undefined, onSome: (id) => ({ gt: id }) }),
          ),
        },
        orderBy: { memberId: "asc" },
        select: { memberId: true, bannerImage: true },
        take: RECONCILE_BATCH_SIZE,
      })
      .pipe(
        Effect.map(
          Array.map(({ memberId, bannerImage }) => ({ id: memberId, image: bannerImage })),
        ),
      ),
    appStreams: db.appStream
      .findMany({
        where: { ...wheres.appStreams, ...afterCursor(drain, "appStreams") },
        orderBy: pageOrder(drain, { createdAt: "asc" as const }),
        select: { id: true, avatarKey: true },
        take: RECONCILE_BATCH_SIZE,
      })
      .pipe(Effect.map(Array.map(({ id, avatarKey }) => ({ id, image: avatarKey })))),
    apps: db.app
      .findMany({
        where: { ...wheres.apps, ...afterCursor(drain, "apps") },
        orderBy: pageOrder(drain, { createdAt: "asc" as const }),
        select: { id: true, iconAssetId: true },
        take: RECONCILE_BATCH_SIZE,
      })
      .pipe(Effect.map(Array.map(({ id, iconAssetId }) => ({ id, image: iconAssetId })))),
    orgs: db.organization
      .findMany({
        where: { ...wheres.orgs, ...afterCursor(drain, "orgs") },
        orderBy: pageOrder(drain, { createdAt: "asc" as const }),
        select: { id: true, logo: true },
        take: RECONCILE_BATCH_SIZE,
      })
      .pipe(Effect.map(Array.map(({ id, logo }) => ({ id, image: logo })))),
    teams: db.team.findMany({
      where: { ...wheres.teams, ...afterCursor(drain, "teams") },
      orderBy: pageOrder(drain, { id: "asc" as const }),
      select: { id: true, image: true },
      take: RECONCILE_BATCH_SIZE,
    }),
    users: db.user.findMany({
      where: { ...wheres.users, ...afterCursor(drain, "users") },
      orderBy: pageOrder(drain, { createdAt: "asc" as const }),
      select: { id: true, image: true },
      take: RECONCILE_BATCH_SIZE,
    }),
    customEmojis: db.customEmoji.findMany({
      where: { ...wheres.customEmojis, ...afterCursor(drain, "customEmojis") },
      orderBy: pageOrder(drain, { createdAt: "asc" as const }),
      select: { id: true, image: true },
      take: RECONCILE_BATCH_SIZE,
    }),
  });
});

export const reconcileImageTransformsPass = Effect.fn("ReconcileImageTransformsJob.pass")(
  function* (drain: Option.Option<ReconcileCursor>) {
    const cdnPrefixes = yield* knownCdnPrefixes;

    const files = yield* scheduleFileTransforms(drain);
    const entities = yield* loadUnstampedEntities({ cdnPrefixes, drain });
    const uncaptioned = yield* enqueueCustomEmojiCaptionBackfill(drain);
    const counts = {
      files: files.length,
      orgs: yield* scheduleEntityTransforms({ entities: entities.orgs, kind: "org" }),
      teams: yield* scheduleEntityTransforms({ entities: entities.teams, kind: "team" }),
      users: yield* scheduleEntityTransforms({ entities: entities.users, kind: "user" }),
      memberBanners: yield* scheduleEntityTransforms({
        entities: entities.memberBanners,
        kind: "member-banner",
      }),
      appStreams: yield* scheduleEntityTransforms({
        entities: entities.appStreams,
        kind: "app-stream",
      }),
      apps: yield* scheduleEntityTransforms({ entities: entities.apps, kind: "app" }),
      customEmojis: yield* scheduleEntityTransforms({
        entities: entities.customEmojis,
        kind: "emoji",
      }),
      customEmojiCaptions: uncaptioned.length,
    };

    yield* Effect.annotateCurrentSpan(counts);
    yield* Effect.logInfo("Scheduled image transforms for unreconciled images", counts);

    const cursor = pipe(
      Option.getOrElse(drain, (): ReconcileCursor => ({})),
      (current) => advanceCursor(current, "files", files),
      (current) => advanceCursor(current, "orgs", entities.orgs),
      (current) => advanceCursor(current, "teams", entities.teams),
      (current) => advanceCursor(current, "users", entities.users),
      (current) => advanceCursor(current, "memberBanners", entities.memberBanners),
      (current) => advanceCursor(current, "appStreams", entities.appStreams),
      (current) => advanceCursor(current, "apps", entities.apps),
      (current) => advanceCursor(current, "customEmojis", entities.customEmojis),
      (current) => advanceCursor(current, "customEmojiCaptions", uncaptioned),
    );

    return { counts, cursor };
  },
);

const drainReconcile = Effect.fn("ReconcileImageTransformsJob.drain")(function* () {
  const first = yield* reconcileImageTransformsPass(Option.some({}));

  return yield* Effect.iterate(first, {
    while: ({ counts }) => Number.sumAll(Object.values(counts)) > 0,
    body: ({ cursor }) => reconcileImageTransformsPass(Option.some(cursor)),
  });
});

export const ReconcileImageTransforms = createJob({
  id: "reconcile-image-transforms",
  concurrency: 1,
  payload: Schema.Struct({
    drain: Schema.optionalWith(Schema.Boolean, { default: () => false }),
  }),
  run: Effect.fn("ReconcileImageTransformsJob.run")(function* ({ drain }, _mutationId) {
    yield* Effect.annotateCurrentSpan({ drain });
    yield* Effect.if(drain, {
      onTrue: drainReconcile,
      onFalse: () => reconcileImageTransformsPass(Option.none()),
    });
  }),
});
