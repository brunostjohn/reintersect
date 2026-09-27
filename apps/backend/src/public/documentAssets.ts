import type {
  ReintersectApiPrincipal,
  ReintersectDocument,
  ReintersectJsonValue,
} from "@reintersect/api";
import type { DocumentAssetOccurrence, ResolvedDocumentAsset } from "./types";
import { ReintersectFileUploadSchema } from "@reintersect/api";
import { ReintersectApiInvalidAssetReferenceError } from "@reintersect/api/errors";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, HashMap, HashSet, Option, pipe, Schema } from "effect";
import { isRecord } from "./documentTraversal";
import { internalError, reintersectApiErrorFields } from "./errors";

type AssetReferenceReason = "conflict" | "missing" | "not-ready";

const MIME_TYPE_PREFIX_BY_KIND = {
  file: "",
  image: "image/",
  video: "video/",
} satisfies Record<DocumentAssetOccurrence["kind"], string>;

interface ResolveDocumentAssetsOptions {
  readonly existingReplyId?: string;
  readonly occurrences: ReadonlyArray<DocumentAssetOccurrence>;
  readonly principal: ReintersectApiPrincipal;
}

export const invalidAsset = (
  occurrence: Pick<DocumentAssetOccurrence, "id" | "path">,
  reason: AssetReferenceReason,
) =>
  new ReintersectApiInvalidAssetReferenceError({
    ...reintersectApiErrorFields("The asset is unavailable for this reply.", [
      ...occurrence.path,
      "attrs",
      "id",
    ]),
    assetId: occurrence.id,
    reason,
  });

const locationIsAvailable = (
  row: { readonly locationId: string | null; readonly uploadLocation: string | null },
  existingReplyId: string | undefined,
) =>
  (row.locationId === null && row.uploadLocation === null) ||
  (existingReplyId !== undefined &&
    row.locationId === existingReplyId &&
    row.uploadLocation === "Comment");

export const resolveDocumentAssets = Effect.fn("reintersectApi.document.resolveAssets")(function* ({
  existingReplyId,
  occurrences,
  principal,
}: ResolveDocumentAssetsOptions) {
  const db = yield* PrismaService;

  const ids = pipe(
    occurrences,
    Array.map(({ id }) => id),
    HashSet.fromIterable,
    Array.fromIterable,
  );
  const rows = yield* db.fileUpload
    .findMany({
      where: {
        id: { in: ids },
        memberId: principal.memberId,
        member: { organizationId: principal.workspaceId },
      },
      select: {
        fileName: true,
        fileSize: true,
        id: true,
        locationId: true,
        mimeType: true,
        status: true,
        uploadLocation: true,
        videoAsset: { select: { aspectRatio: true, durationMs: true } },
      },
    })
    .pipe(
      Effect.catchTag("PrismaConnectionError", () =>
        Effect.fail(internalError("The referenced assets could not be loaded.")),
      ),
    );
  const rowsById = pipe(
    rows,
    Array.map((row) => [row.id, row] as const),
    HashMap.fromIterable,
  );

  const entries = yield* Effect.forEach(occurrences, (occurrence) =>
    HashMap.get(rowsById, occurrence.id).pipe(
      Option.match({
        onNone: () => Effect.fail(invalidAsset(occurrence, "missing")),
        onSome: (row) =>
          Effect.gen(function* () {
            if (row.status !== "Uploaded") {
              return yield* invalidAsset(occurrence, "not-ready");
            }
            if (!locationIsAvailable(row, existingReplyId)) {
              return yield* invalidAsset(occurrence, "conflict");
            }

            const metadata = yield* Schema.decodeUnknown(ReintersectFileUploadSchema)({
              id: row.id,
              mimeType: row.mimeType,
              name: row.fileName,
              size: row.fileSize,
            }).pipe(
              Effect.catchTag("ParseError", () =>
                Effect.fail(invalidAsset(occurrence, "conflict")),
              ),
            );
            if (!metadata.mimeType.startsWith(MIME_TYPE_PREFIX_BY_KIND[occurrence.kind])) {
              return yield* invalidAsset(occurrence, "conflict");
            }

            const asset: ResolvedDocumentAsset = {
              ...metadata,
              video: Option.fromNullable(row.videoAsset),
            };

            return [occurrence.id, asset] as const;
          }),
      }),
    ),
  );

  return HashMap.fromIterable(entries);
});

export const enrichDocumentAssets = (
  value: ReintersectJsonValue,
  assets: HashMap.HashMap<string, ResolvedDocumentAsset>,
): ReintersectJsonValue => {
  if (Array.isArray(value)) {
    return pipe(
      value,
      Array.map((child) => enrichDocumentAssets(child as ReintersectJsonValue, assets)),
    );
  }
  if (!isRecord(value)) return value;

  const entries = pipe(
    Object.entries(value),
    Array.map(
      ([key, child]) => [key, enrichDocumentAssets(child as ReintersectJsonValue, assets)] as const,
    ),
  );
  const enriched = Object.fromEntries(entries);
  if (value.type !== "file" && value.type !== "image" && value.type !== "video") return enriched;

  const attributes = isRecord(value.attrs) ? value.attrs : {};
  const metadata = pipe(
    typeof attributes.id === "string" ? attributes.id : undefined,
    Option.fromNullable,
    Option.flatMap((id) => HashMap.get(assets, id)),
  );

  return Option.match(metadata, {
    onNone: () => enriched,
    onSome: (asset): ReintersectJsonValue => {
      if (value.type === "image") {
        return {
          ...enriched,
          attrs: {
            alt: typeof attributes.alt === "string" ? attributes.alt : null,
            blurhash: null,
            height: null,
            id: asset.id,
            src: asset.id,
            title: asset.name,
            width: null,
          },
        };
      }

      if (value.type === "video") {
        const video = Option.getOrElse(asset.video, () => ({
          aspectRatio: Option.getOrNull(
            Schema.decodeUnknownOption(Schema.String)(attributes.aspectRatio),
          ),
          durationMs: Option.getOrNull(
            Schema.decodeUnknownOption(Schema.Number)(attributes.durationMs),
          ),
        }));

        return {
          ...enriched,
          attrs: {
            aspectRatio: video.aspectRatio,
            durationMs: video.durationMs,
            id: asset.id,
            size: asset.size,
            title: asset.name,
            type: asset.mimeType,
          },
        };
      }

      return {
        ...enriched,
        attrs: {
          file: null,
          id: asset.id,
          size: asset.size,
          title: asset.name,
          type: asset.mimeType,
        },
      };
    },
  });
};

export const canonicalizeDocumentAssets = Effect.fn("reintersectApi.document.canonicalizeAssets")(
  function* (document: ReintersectDocument, options: ResolveDocumentAssetsOptions) {
    const assets = yield* resolveDocumentAssets(options);
    return enrichDocumentAssets(document, assets) as ReintersectDocument;
  },
);
