import type { SummaryUpload } from "#jobs/summarizeDocument/upload";
import { PrismaService } from "@reintersect/database";
import { Effect, Option } from "effect";
import { withUploadDiscordPrivacy } from "#ai/discordPrivacy";
import { documentSummariesActive, generateDocumentSummary } from "#jobs/summarizeDocument/generate";
import { documentSummaryInput } from "#jobs/summarizeDocument/input";
import { persistDocumentSummary } from "#jobs/summarizeDocument/persist";
import { localDocumentSummary } from "#jobs/summarizeDocument/tiny";
import {
  loadDocumentLocation,
  SUMMARY_UPLOAD_SELECT,
  settledDerivative,
} from "#jobs/summarizeDocument/upload";
import { recordDocumentMemory } from "#memory/documentMemory";

interface SummarizeOptions {
  readonly derivationRevision: number;
  readonly upload: SummaryUpload;
}

const summarizeAndPersist = Effect.fn("summarizeDocument.summarize")(function* ({
  derivationRevision,
  upload,
}: SummarizeOptions) {
  const generated = yield* Option.match(localDocumentSummary(upload.parts), {
    onNone: () =>
      generateDocumentSummary({ fileUploadId: upload.id, input: documentSummaryInput(upload) }),
    onSome: Effect.succeed,
  });
  const persisted = yield* persistDocumentSummary({
    ...generated,
    derivationRevision,
    fileUploadId: upload.id,
  });

  if (!persisted) {
    yield* Effect.logInfo("Dropped a document summary for a superseded derivation", {
      fileUploadId: upload.id,
    });
  }

  return persisted ? Option.some(generated.summary) : Option.none<string>();
});

export const summarizeDocument = Effect.fn("summarizeDocument.run")(function* (
  fileUploadId: string,
) {
  const db = yield* PrismaService;

  yield* Effect.annotateCurrentSpan({ "asset.file_upload_id": fileUploadId });
  const found = yield* db.fileUpload
    .findUnique({ where: { id: fileUploadId }, select: SUMMARY_UPLOAD_SELECT })
    .pipe(Effect.map(Option.fromNullable));
  const settled = Option.flatMap(found, settledDerivative);

  if (Option.isNone(found) || Option.isNone(settled)) {
    return yield* Effect.logInfo("Skipped a document summary that is not due", { fileUploadId });
  }
  if (!(yield* documentSummariesActive)) return;

  const upload = found.value;
  const { derivationRevision, summarizedRevision, summaryText } = settled.value;
  const summary = yield* Effect.if(summarizedRevision < derivationRevision, {
    onTrue: () =>
      summarizeAndPersist({ derivationRevision, upload }).pipe(withUploadDiscordPrivacy(upload)),
    onFalse: () => Effect.succeed(Option.some(summaryText)),
  });

  if (Option.isNone(summary) || upload.agentAttachmentSource === "Agent") return;

  const location = yield* loadDocumentLocation(upload);

  if (Option.isNone(location)) return;

  yield* recordDocumentMemory({
    createdAt: upload.createdAt,
    fileUploadId,
    location: location.value,
    organizationId: upload.member.organizationId,
    revision: derivationRevision,
    summaryText: summary.value,
    uploader: { memberId: upload.memberId, userId: upload.member.userId },
  });
});
