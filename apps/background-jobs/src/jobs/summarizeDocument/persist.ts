import { PrismaService } from "@reintersect/database";
import { Effect } from "effect";
import { SearchSyncScheduler } from "#services/searchSync";

export interface PersistDocumentSummaryOptions {
  readonly derivationRevision: number;
  readonly fileUploadId: string;
  readonly model: string | null;
  readonly shortSummary: string;
  readonly summary: string;
}

export const persistDocumentSummary = Effect.fn("summarizeDocument.persist")(function* ({
  derivationRevision,
  fileUploadId,
  model,
  shortSummary,
  summary,
}: PersistDocumentSummaryOptions) {
  const db = yield* PrismaService;
  const searchSync = yield* SearchSyncScheduler;

  const { count } = yield* db.fileUploadDerivative.updateMany({
    where: { fileUploadId, derivationRevision, summarizedRevision: { lt: derivationRevision } },
    data: {
      summaryModel: model,
      summaryShort: shortSummary,
      summaryText: summary,
      summarizedRevision: derivationRevision,
    },
  });

  if (count === 0) return false;

  yield* searchSync.scheduleAssetSync(fileUploadId);

  return true;
});
