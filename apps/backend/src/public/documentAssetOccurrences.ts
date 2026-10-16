import type { DocumentAssetOccurrence, DocumentNodeOccurrence } from "./types";
import { ReintersectFileIdSchema } from "@reintersect/api";
import { Effect, Schema } from "effect";
import { invalidAsset } from "./documentAssets";
import { isRecord } from "./documentTraversal";
import { invalidDocument } from "./errors";

const attributesOf = (occurrence: DocumentNodeOccurrence) =>
  Effect.succeed(occurrence.node.attrs).pipe(
    Effect.filterOrFail(isRecord, () =>
      invalidDocument({ path: [...occurrence.path, "attrs"], reason: "invalid-attributes" }),
    ),
  );

export const inspectDocumentAsset = Effect.fn("reintersectApi.document.inspectAsset")(function* (
  occurrence: DocumentNodeOccurrence,
) {
  const attributes = yield* attributesOf(occurrence);
  const rawId = attributes.id;
  const id = yield* Schema.decodeUnknown(ReintersectFileIdSchema)(rawId).pipe(
    Effect.filterOrFail(
      (value) => value.trim().length > 0,
      () =>
        invalidAsset(
          { id: typeof rawId === "string" ? rawId : "", path: occurrence.path },
          "missing",
        ),
    ),
    Effect.catchTag("ParseError", () =>
      Effect.fail(
        invalidAsset(
          { id: typeof rawId === "string" ? rawId : "", path: occurrence.path },
          "missing",
        ),
      ),
    ),
  );

  return {
    id,
    kind: occurrence.node.type as DocumentAssetOccurrence["kind"],
    path: occurrence.path,
  } satisfies DocumentAssetOccurrence;
});
