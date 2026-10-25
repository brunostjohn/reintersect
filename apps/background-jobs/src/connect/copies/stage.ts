import type { TeamConnectionPeer } from "@reintersect/database/generatedClient";
import type { CopyLocation, CopySet, StageCopiesOptions } from "#connect/copies/types";
import { PrismaService } from "@reintersect/database";
import {
  getMatchingNodes,
  getUploadAssetIds,
  VideoMomentAttrsSchema,
  VOICE_MEMO,
} from "@reintersect/tiptap/isomorphic";
import { Array, Effect, HashMap, HashSet, Option, Schema } from "effect";
import { stageCopy } from "#connect/copies/create";
import { NO_COPY_SET, ORIGIN_UPLOAD_SELECT } from "#connect/copies/types";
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

interface StagedOwner {
  readonly orgId: string;
  readonly memberId: string;
}

interface StageOwnedOptions {
  readonly targetPeer: TeamConnectionPeer;
  readonly owner: StagedOwner;
  readonly source: CopyLocation;
  readonly uploadIds: ReadonlyArray<string>;
}

const stageOwned = Effect.fn("connect.copies.stageOwned")(function* ({
  targetPeer,
  owner,
  source,
  uploadIds,
}: StageOwnedOptions) {
  const origins = yield* loadOrigins(uploadIds, source);
  const staged = yield* Effect.forEach(origins, (origin) =>
    stageCopy({ origin, targetPeerId: targetPeer.id, ...owner }).pipe(
      Effect.map(Option.map((copyId) => [origin.id, copyId] as const)),
    ),
  );

  return HashMap.fromIterable(Array.getSomes(staged));
});

const copyOwner = Effect.fn("connect.copies.owner")(function* (
  targetPeer: TeamConnectionPeer,
  createdByMemberId: string | null,
) {
  const owner = yield* targetFileOwner(targetPeer, createdByMemberId);

  if (Option.isNone(owner)) {
    yield* Effect.logWarning("No member can own connect copies", { peerId: targetPeer.id });
  }

  return owner;
});

export interface StageUploadCopiesOptions {
  readonly targetPeer: TeamConnectionPeer;
  readonly createdByMemberId: string | null;
  readonly source: CopyLocation;
  readonly uploadIds: ReadonlyArray<string>;
}

export const stageUploadCopies = Effect.fn("connect.copies.stageUploads")(function* ({
  targetPeer,
  createdByMemberId,
  source,
  uploadIds,
}: StageUploadCopiesOptions) {
  if (!Array.isNonEmptyReadonlyArray(uploadIds)) return NO_COPY_SET;

  const owner = yield* copyOwner(targetPeer, createdByMemberId);

  if (Option.isNone(owner)) return NO_COPY_SET;

  const owned = yield* stageOwned({ targetPeer, owner: owner.value, source, uploadIds });

  return { targets: owned, owned: HashSet.fromIterable(HashMap.values(owned)) } satisfies CopySet;
});

export const stageCopies = Effect.fn("connect.copies.stage")(function* ({
  targetPeer,
  sourceOrgId,
  createdByMemberId,
  source,
  documents,
}: StageCopiesOptions) {
  const memos = HashSet.fromIterable(
    Array.flatMap(documents, (document) =>
      Array.filterMap(getMatchingNodes(document, VOICE_MEMO), (node) =>
        Schema.decodeUnknownOption(Schema.NonEmptyString)(node.attrs?.id),
      ),
    ),
  );
  const uploads = Array.dedupe(
    Array.filter(Array.flatMap(documents, getUploadAssetIds), (id) => !HashSet.has(memos, id)),
  );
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
    return NO_COPY_SET;
  }

  const owner = yield* copyOwner(targetPeer, createdByMemberId);

  if (Option.isNone(owner)) return NO_COPY_SET;

  const owned = yield* stageOwned({ targetPeer, owner: owner.value, source, uploadIds: uploads });
  const linked = yield* linkMoments({
    assetIds: Array.filter(moments, (id) => !HashMap.has(owned, id)),
    sourceOrgId,
    targetOrgId: owner.value.orgId,
  });

  yield* Effect.annotateCurrentSpan({
    "connect.copies.referenced": uploads.length,
    "connect.copies.staged": HashMap.size(owned),
    "connect.copies.linked": HashMap.size(linked),
  });

  return {
    targets: HashMap.union(owned, linked),
    owned: HashSet.fromIterable(HashMap.values(owned)),
  } satisfies CopySet;
});
