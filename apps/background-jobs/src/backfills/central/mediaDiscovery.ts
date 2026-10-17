import type { BackfillScope, BackfillTarget, DiscoverBackfillOptions } from "./types";
import { PrismaService } from "@reintersect/database";
import { LADDER_REVISION } from "@reintersect/effect/imageVariants";
import { Array, Effect, Match, Option } from "effect";
import { captioningActive } from "#assets/caption";
import { knownCdnPrefixes } from "#assets/cdnPrefixes";
import { PAGE_RENDER_BACKFILL_WHERE, pendingPageIndexes } from "#jobs/backfillPageRenders";
import { UNCAPTIONED_CUSTOM_EMOJI_WHERE } from "#jobs/customEmojiCaptionBackfill";
import {
  TRANSFORMABLE_UPLOAD_WHERE,
  unstampedEntityImageWheres,
} from "#jobs/reconcileImageTransforms";
import { legacyVideoUploadsWhere } from "#videos/legacyVideoUploads";

export const MEDIA_PAGE_SIZE = 100;

export const workspaceFilter = (scope: BackfillScope) =>
  scope.kind === "all" ? undefined : { in: [...scope.workspaceIds] };

interface MediaPageOptions {
  readonly request: DiscoverBackfillOptions;
  readonly items: ReadonlyArray<BackfillTarget>;
  readonly phases: number;
}

export const mediaPage = (options: MediaPageOptions) => {
  const phase = options.request.cursor?.phase ?? 0;
  const after = Option.getOrNull(Array.last(options.items).pipe(Option.map(({ id }) => id)));

  if (options.items.length === MEDIA_PAGE_SIZE) {
    return { items: options.items, nextCursor: { phase, after } };
  }

  return {
    items: options.items,
    nextCursor: phase + 1 < options.phases ? { phase: phase + 1, after: null } : null,
  };
};

export const discoverPageRenders = Effect.fn("backfills.pageRenders.discover")(function* (
  request: DiscoverBackfillOptions,
) {
  const db = yield* PrismaService;

  const rows = yield* db.fileUpload.findMany({
    where: {
      ...PAGE_RENDER_BACKFILL_WHERE,
      id: request.cursor?.after ? { gt: request.cursor.after } : undefined,
      createdAt: { lte: request.cutoff },
      member: { organizationId: workspaceFilter(request.scope) },
    },
    select: {
      id: true,
      fileName: true,
      mimeType: true,
      pageCount: true,
      renderedPageCount: true,
      member: { select: { organizationId: true } },
    },
    orderBy: { id: "asc" },
    take: MEDIA_PAGE_SIZE,
  });

  const items = Array.map(rows, ({ id, member, ...file }) => ({
    kind: "file",
    id,
    workspaceIds: [member.organizationId],
    attributes: { pages: pendingPageIndexes(file).length },
  }));
  const page = mediaPage({ request, phases: 1, items });

  return { ...page, items: Array.filter(items, ({ attributes }) => attributes.pages > 0) };
});

export const discoverImageTransforms = Effect.fn("backfills.images.discover")(function* (
  request: DiscoverBackfillOptions,
) {
  const db = yield* PrismaService;

  const prefixes = yield* knownCdnPrefixes;
  const captions = yield* captioningActive;
  const wheres = unstampedEntityImageWheres(prefixes);
  const organizationId = workspaceFilter(request.scope);
  const page = {
    orderBy: { id: "asc" as const },
    take: MEDIA_PAGE_SIZE,
  };
  const bounds = {
    id: request.cursor?.after ? { gt: request.cursor.after } : undefined,
    createdAt: { lte: request.cutoff },
  };
  const items = yield* Match.value(request.cursor?.phase ?? 0).pipe(
    Match.when(0, () =>
      db.fileUpload
        .findMany({
          ...page,
          where: {
            ...TRANSFORMABLE_UPLOAD_WHERE,
            ...bounds,
            transformRevision: { lt: LADDER_REVISION },
            member: { organizationId },
          },
          select: { id: true, member: { select: { organizationId: true } } },
        })
        .pipe(
          Effect.map(
            Array.map(({ id, member }) => ({
              kind: "file",
              id,
              workspaceIds: [member.organizationId],
              attributes: {},
            })),
          ),
        ),
    ),
    Match.when(1, () =>
      db.organization
        .findMany({
          ...page,
          where: { ...wheres.orgs, ...bounds, AND: [{ id: organizationId }] },
          select: { id: true, logo: true },
        })
        .pipe(
          Effect.map(
            Array.map(({ id, logo }) => ({
              kind: "org",
              id,
              workspaceIds: [id],
              attributes: { image: logo },
            })),
          ),
        ),
    ),
    Match.when(2, () =>
      db.team
        .findMany({
          ...page,
          where: { ...wheres.teams, ...bounds, orgId: organizationId },
          select: { id: true, image: true, orgId: true },
        })
        .pipe(
          Effect.map(
            Array.map(({ id, image, orgId }) => ({
              kind: "team",
              id,
              workspaceIds: [orgId],
              attributes: { image },
            })),
          ),
        ),
    ),
    Match.when(3, () =>
      db.user
        .findMany({
          ...page,
          where: {
            ...wheres.users,
            ...bounds,
            members: request.scope.kind === "all" ? undefined : { some: { organizationId } },
          },
          select: {
            id: true,
            image: true,
            members: { where: { organizationId }, select: { organizationId: true } },
          },
        })
        .pipe(
          Effect.map(
            Array.map(({ id, image, members }) => ({
              kind: "user",
              id,
              workspaceIds: Array.dedupe(Array.map(members, (member) => member.organizationId)),
              attributes: { image },
            })),
          ),
        ),
    ),
    Match.when(4, () =>
      db.customEmoji
        .findMany({
          ...page,
          where: {
            ...bounds,
            organizationId,
            deletedAt: null,
            OR: captions
              ? [wheres.customEmojis, UNCAPTIONED_CUSTOM_EMOJI_WHERE]
              : [wheres.customEmojis],
          },
          select: { id: true, image: true, organizationId: true },
        })
        .pipe(
          Effect.map(
            Array.map(({ id, image, organizationId: workspaceId }) => ({
              kind: "emoji",
              id,
              workspaceIds: [workspaceId],
              attributes: { image },
            })),
          ),
        ),
    ),
    Match.when(5, () =>
      db.memberProfile
        .findMany({
          orderBy: { memberId: "asc" },
          take: MEDIA_PAGE_SIZE,
          where: {
            ...wheres.memberBanners,
            memberId: bounds.id,
            createdAt: bounds.createdAt,
            member: { organizationId },
          },
          select: {
            memberId: true,
            bannerImage: true,
            member: { select: { organizationId: true } },
          },
        })
        .pipe(
          Effect.map(
            Array.map(({ memberId, bannerImage, member }) => ({
              kind: "member-banner",
              id: memberId,
              workspaceIds: [member.organizationId],
              attributes: { image: bannerImage },
            })),
          ),
        ),
    ),
    Match.when(6, () =>
      db.appStream
        .findMany({
          ...page,
          where: { ...wheres.appStreams, ...bounds, team: { orgId: organizationId } },
          select: { id: true, avatarKey: true, team: { select: { orgId: true } } },
        })
        .pipe(
          Effect.map(
            Array.map(({ id, avatarKey, team }) => ({
              kind: "app-stream",
              id,
              workspaceIds: [team.orgId],
              attributes: { image: avatarKey },
            })),
          ),
        ),
    ),
    Match.when(7, () =>
      db.app
        .findMany({
          ...page,
          where: { ...wheres.apps, ...bounds, organizationId },
          select: { id: true, iconAssetId: true, organizationId: true },
        })
        .pipe(
          Effect.map(
            Array.map(({ id, iconAssetId, organizationId: workspaceId }) => ({
              kind: "app",
              id,
              workspaceIds: [workspaceId],
              attributes: { image: iconAssetId },
            })),
          ),
        ),
    ),
    Match.orElse(() => Effect.succeed([])),
  );

  return mediaPage({ request, items, phases: 8 });
});

export const discoverVideoRewrites = Effect.fn("backfills.videos.discoverRewrites")(function* (
  request: DiscoverBackfillOptions,
) {
  const db = yield* PrismaService;

  const rows = yield* db.fileUpload.findMany({
    where: {
      ...legacyVideoUploadsWhere(undefined),
      id: request.cursor?.after ? { gt: request.cursor.after } : undefined,
      createdAt: { lte: request.cutoff },
      member: { organizationId: workspaceFilter(request.scope) },
    },
    select: { id: true, member: { select: { organizationId: true } } },
    orderBy: { id: "asc" },
    take: MEDIA_PAGE_SIZE,
  });

  return mediaPage({
    request,
    phases: 1,
    items: Array.map(rows, ({ id, member }) => ({
      kind: "video",
      id,
      workspaceIds: [member.organizationId],
      attributes: {},
    })),
  });
});

export const discoverFailedVideoIngests = Effect.fn("backfills.videos.discoverFailed")(function* (
  request: DiscoverBackfillOptions,
) {
  const db = yield* PrismaService;

  const rows = yield* db.videoAsset.findMany({
    where: {
      status: "Errored",
      muxAssetId: null,
      fileUploadId: request.cursor?.after ? { gt: request.cursor.after } : undefined,
      createdAt: { lte: request.cutoff },
      orgId: workspaceFilter(request.scope),
      fileUpload: { status: "Uploaded", createdAt: { lte: request.cutoff } },
    },
    select: { fileUploadId: true, orgId: true },
    orderBy: { fileUploadId: "asc" },
    take: MEDIA_PAGE_SIZE,
  });

  return mediaPage({
    request,
    phases: 1,
    items: Array.map(rows, ({ fileUploadId, orgId }) => ({
      kind: "video",
      id: fileUploadId,
      workspaceIds: [orgId],
      attributes: {},
    })),
  });
});
