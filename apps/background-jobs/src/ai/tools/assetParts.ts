import { PrismaService } from "@reintersect/database";
import { Array, Effect, HashMap, Option, pipe } from "effect";

export { partKind as assetPartKind } from "#assets/partKinds";

export const partNumber = (part: { readonly index: number }) => part.index + 1;

export const loadAssetDocument = Effect.fn("ai.assetParts.loadDocument")(function* (
  fileUploadId: string,
) {
  const db = yield* PrismaService;

  const file = yield* db.fileUpload.findUnique({
    where: { id: fileUploadId },
    select: {
      pageCount: true,
      renderedPageCount: true,
      derivative: { select: { summaryText: true, summaryShort: true } },
      parts: {
        orderBy: { index: "asc" },
        select: {
          kind: true,
          index: true,
          label: true,
          charCount: true,
          figureHeavy: true,
          ocr: true,
          meta: true,
        },
      },
    },
  });

  return pipe(
    Option.fromNullable(file),
    Option.match({
      onNone: () => ({
        pageCount: null,
        renderedPageCount: 0,
        summaryText: "",
        summaryShort: "",
        parts: Array.empty(),
      }),
      onSome: ({ derivative, pageCount, parts, renderedPageCount }) => ({
        pageCount,
        renderedPageCount,
        summaryText: derivative?.summaryText ?? "",
        summaryShort: derivative?.summaryShort ?? "",
        parts,
      }),
    }),
  );
});

export type AssetDocument = Effect.Effect.Success<ReturnType<typeof loadAssetDocument>>;

export type AssetPartSummary = AssetDocument["parts"][number];

interface LoadPartTextsOptions {
  readonly fileUploadId: string;
  readonly indexes: ReadonlyArray<number>;
}

export const loadPartTexts = Effect.fn("ai.assetParts.loadTexts")(function* ({
  fileUploadId,
  indexes,
}: LoadPartTextsOptions) {
  const db = yield* PrismaService;

  const parts = yield* db.fileUploadPart.findMany({
    where: { fileUploadId, index: { in: [...indexes] } },
    orderBy: { index: "asc" },
    select: { index: true, text: true },
  });

  return HashMap.fromIterable(Array.map(parts, ({ index, text }) => [index, text] as const));
});
