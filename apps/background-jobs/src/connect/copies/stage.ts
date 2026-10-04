import type { CopyLocation, StageCopiesOptions } from "#connect/copies/types";
import { PrismaService } from "@reintersect/database";
import {
  getMatchingNodes,
  getUploadAssetIds,
  VideoMomentAttrsSchema,
} from "@reintersect/tiptap/isomorphic";
import { Array, Effect, HashMap, HashSet, Option, Schema } from "effect";
import { stageCopy } from "#connect/copies/create";
import { NO_COPIES, ORIGIN_UPLOAD_SELECT } from "#connect/copies/types";
import { targetFileOwner } from "#connect/fileOwner";

const loadOrigins = Effect.fn("connect.copies.loadOrigins")(function* (
  ids: ReadonlyArray<string>,
  { uploadLocation, locationId }: CopyLocation,
) {
  const db = yield* PrismaService;

  if (!Array.isNonEmptyReadonlyArray(ids)) return [];

  return yield* db.fileUpload.findMany({
    where: { id: { in: [...ids] }, status: "Uploaded", uploadLocation, locationId },
    orderBy: { id: "asc" },
    select: ORIGIN_UPLOAD_SELECT,
  });
});

interface LinkMomentsOptions {
  readonly assetIds: ReadonlyArray<string>;
  readonly sourceOrgId: string | null;
  readonly targetOrgId: string;
}

const linkMoments = Effect.fn("connect.copies.linkMoments")(function* ({
  assetIds,
  sourceOrgId,
  targetOrgId,
}: LinkMomentsOptions) {
  const db = yield* PrismaService;

  if (sourceOrgId === null || !Array.isNonEmptyReadonlyArray(assetIds)) {
    return HashMap.empty<string, string>();
  }

  const sources = yield* db.videoAsset.findMany({
    where: { fileUploadId: { in: [...assetIds] }, orgId: sourceOrgId, playbackId: { not: null } },
    select: { fileUploadId: true, playbackId: true },
  });
  const playbackIds = Array.filterMap(sources, ({ playbackId }) => Option.fromNullable(playbackId));
  const matches = yield* db.videoAsset.findMany({
    where: {
      orgId: targetOrgId,
      playbackId: { in: playbackIds },
      fileUpload: { status: "Uploaded" },
    },
    orderBy: { createdAt: "asc" },
    select: { fileUploadId: true, playbackId: true },
  });

  return HashMap.fromIterable(
    Array.filterMap(sources, ({ fileUploadId, playbackId }) =>
      Option.map(
        Array.findFirst(matches, (match) => match.playbackId === playbackId),
        (match) => [fileUploadId, match.fileUploadId] as const,
      ),
    ),
  );
});

export const stageCopies = Effect.fn("connect.copies.stage")(function* ({
  targetPeer,
  sourceOrgId,
  createdByMemberId,
  source,
  documents,
}: StageCopiesOptions) {
  const uploads = Array.dedupe(Array.flatMap(documents, getUploadAssetIds));
  const moments = Array.dedupe(
    Array.filterMap(
      Array.flatMap(documents, (document) => getMatchingNodes(document, "videoMoment")),
      (node) =>
        Option.map(
          Schema.decodeUnknownOption(VideoMomentAttrsSchema)(node.attrs),
          ({ assetId }) => assetId,
        ),
    ),
  );

  if (Array.isEmptyReadonlyArray(uploads) && Array.isEmptyReadonlyArray(moments)) {
    return NO_COPIES;
  }

  const owner = yield* targetFileOwner(targetPeer, createdByMemberId);

  if (Option.isNone(owner)) {
    yield* Effect.logWarning("No member can own connect copies", { peerId: targetPeer.id });

    return NO_COPIES;
  }

  const { orgId, memberId } = owner.value;
  const origins = yield* loadOrigins(uploads, source);
  const staged = yield* Effect.forEach(origins, (origin) =>
    stageCopy({ origin, targetPeerId: targetPeer.id, orgId, memberId }).pipe(
      Effect.map(Option.map((copyId) => [origin.id, copyId] as const)),
    ),
  );
  const owned = HashMap.fromIterable(Array.getSomes(staged));
  const linked = yield* linkMoments({
    assetIds: Array.filter(moments, (id) => !HashMap.has(owned, id)),
    sourceOrgId,
    targetOrgId: orgId,
  });

  yield* Effect.annotateCurrentSpan({
    "connect.copies.referenced": uploads.length,
    "connect.copies.staged": HashMap.size(owned),
    "connect.copies.linked": HashMap.size(linked),
  });

  return {
    targets: HashMap.union(owned, linked),
    owned: HashSet.fromIterable(HashMap.values(owned)),
  };
});
