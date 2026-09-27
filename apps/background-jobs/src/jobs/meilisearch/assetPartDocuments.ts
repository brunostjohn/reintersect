import type { FileUploadPart } from "@reintersect/database";
import type { AssetPartsIndexDocument, AssetsIndexDocument } from "@reintersect/effect/types";
import { PrismaService } from "@reintersect/database";
import { MeilisearchService } from "@reintersect/effect/services";
import { Array, Effect, HashSet, Option, Order, pipe, Schema, Struct } from "effect";
import { partKind } from "#assets/partKinds";
import { SegmentPartMeta } from "#assets/partMeta";
import { utf8ByteLength, utf8Prefix } from "#assets/textCap";
import { loadLiveAssetDocumentIds, loadLiveAssetDocumentsById } from "./assetDocuments";
import { filterEquals } from "./filters";

export const ASSET_PARTS_INDEXED_MAX = 60;

export const ASSET_PART_TEXT_MAX_BYTES = 4 * 1024;

const ASSET_PART_UPLOADS_PAGE_SIZE = 25;

const PART_ID_SEPARATOR = "_";

const PART_SELECT = { index: true, kind: true, label: true, meta: true, text: true } as const;

const ASSET_ACCESS_FIELDS = [
  "authorMemberId",
  "commentId",
  "commentParentId",
  "conversationId",
  "createdAt",
  "fileName",
  "mimeType",
  "orgId",
  "ownerMemberId",
  "postId",
  "sharedWithCircles",
  "sharedWithMembers",
  "source",
  "teamId",
] as const satisfies ReadonlyArray<keyof AssetsIndexDocument & keyof AssetPartsIndexDocument>;

export type IndexedAssetPart = Pick<FileUploadPart, "index" | "kind" | "label" | "meta" | "text">;

export interface BuildAssetPartDocumentsOptions {
  readonly asset: AssetsIndexDocument;
  readonly parts: ReadonlyArray<IndexedAssetPart>;
}

export const assetPartDocumentId = (fileUploadId: string, index: number) =>
  `${fileUploadId}${PART_ID_SEPARATOR}${index}`;

const fileUploadIdOfPartDocument = (documentId: string) =>
  documentId.slice(0, Math.max(0, documentId.lastIndexOf(PART_ID_SEPARATOR)));

export const sliceAssetPartText = (text: string) => {
  if (utf8ByteLength(text) <= ASSET_PART_TEXT_MAX_BYTES) return text;

  const head = utf8Prefix(new TextEncoder().encode(text), ASSET_PART_TEXT_MAX_BYTES);
  const lineEnd = head.lastIndexOf("\n");

  return (lineEnd > 0 ? head.slice(0, lineEnd) : head).trimEnd();
};

const segmentTimes = ({ kind, meta }: IndexedAssetPart) =>
  pipe(
    Option.some(meta),
    Option.filter(() => kind === "Segment"),
    Option.flatMap(Schema.decodeUnknownOption(SegmentPartMeta)),
    Option.getOrElse(() => ({})),
  );

export const buildAssetPartDocuments = ({ asset, parts }: BuildAssetPartDocumentsOptions) =>
  pipe(
    parts,
    Array.sort(Order.mapInput(Order.number, ({ index }: IndexedAssetPart) => index)),
    Array.take(ASSET_PARTS_INDEXED_MAX),
    Array.map(
      (part): AssetPartsIndexDocument => ({
        ...Struct.pick(asset, ...ASSET_ACCESS_FIELDS),
        fileUploadId: asset.id,
        id: assetPartDocumentId(asset.id, part.index),
        index: part.index,
        kind: partKind(part.kind),
        label: part.label,
        number: part.index + 1,
        text: sliceAssetPartText(part.text),
        ...segmentTimes(part),
      }),
    ),
  );

export const loadIndexedAssetParts = Effect.fn("meilisearch.loadIndexedAssetParts")(function* (
  fileUploadId: string,
) {
  const db = yield* PrismaService;

  return yield* db.fileUploadPart.findMany({
    orderBy: { index: "asc" },
    select: PART_SELECT,
    take: ASSET_PARTS_INDEXED_MAX,
    where: { fileUploadId },
  });
});

export const loadAssetPartDocumentsPage = Effect.fn("meilisearch.loadAssetPartDocumentsPage")(
  function* (cursor: Option.Option<string>) {
    const db = yield* PrismaService;

    const uploads = yield* db.fileUpload.findMany({
      orderBy: { id: "asc" },
      select: { id: true },
      take: ASSET_PART_UPLOADS_PAGE_SIZE,
      where: {
        ...Option.match(cursor, { onNone: () => ({}), onSome: (id) => ({ id: { gt: id } }) }),
        parts: { some: {} },
        status: "Uploaded",
      },
    });
    const assets = yield* loadLiveAssetDocumentsById(Array.map(uploads, ({ id }) => id));
    const parts = yield* db.fileUploadPart.findMany({
      orderBy: [{ fileUploadId: "asc" }, { index: "asc" }],
      select: { ...PART_SELECT, fileUploadId: true },
      where: {
        fileUploadId: { in: Array.map(assets, ({ id }) => id) },
        index: { lt: ASSET_PARTS_INDEXED_MAX },
      },
    });
    const partsByUpload = Array.groupBy(parts, ({ fileUploadId }) => fileUploadId);

    return {
      documents: Array.flatMap(assets, (asset) =>
        buildAssetPartDocuments({ asset, parts: partsByUpload[asset.id] ?? [] }),
      ),
      nextCursor:
        uploads.length === ASSET_PART_UPLOADS_PAGE_SIZE
          ? Option.map(Array.last(uploads), ({ id }) => id)
          : Option.none(),
      skipped: [],
    };
  },
);

export const loadLiveAssetPartDocumentIds = Effect.fn("meilisearch.loadLiveAssetPartDocumentIds")(
  function* (documentIds: ReadonlyArray<string>) {
    const db = yield* PrismaService;

    const liveUploadIds = yield* loadLiveAssetDocumentIds(
      Array.dedupe(Array.map(documentIds, fileUploadIdOfPartDocument)),
    );
    const parts = yield* db.fileUploadPart.findMany({
      select: { fileUploadId: true, index: true },
      where: {
        fileUploadId: { in: Array.fromIterable(liveUploadIds) },
        index: { lt: ASSET_PARTS_INDEXED_MAX },
      },
    });
    const liveIds = HashSet.fromIterable(
      Array.map(parts, ({ fileUploadId, index }) => assetPartDocumentId(fileUploadId, index)),
    );

    return Array.filter(documentIds, (id) => HashSet.has(liveIds, id));
  },
);

export const deleteAssetPartDocuments = Effect.fn("meilisearch.deleteAssetPartDocuments")(
  function* (fileUploadId: string) {
    const meilisearch = yield* MeilisearchService;

    const task = yield* meilisearch.assetParts.deleteDocuments({
      filter: filterEquals("fileUploadId", fileUploadId),
    });
    yield* meilisearch.waitForTask(task.taskUid);
  },
);
