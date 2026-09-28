import type { SlackImportExportPartRow } from "$lib/components/slackImport/types";
import { Array, Effect, Schema } from "effect";
import {
  putFile,
  uploadFailureCategory,
} from "$lib/components/agents/composer/composerAttachmentUpload";
import { SlackImportRPCClient } from "$lib/components/slackImport/slackImportActions.svelte";

const ZIP_CONTENT_TYPE = "application/zip";

const UPLOADED_PART_STATUSES: ReadonlyArray<SlackImportExportPartRow["status"]> = [
  "uploaded",
  "inspecting",
  "inspected",
  "importing",
  "imported",
];

export class SlackExportPutError extends Schema.TaggedError<SlackExportPutError>()(
  "SlackExportPutError",
  { category: Schema.Literal("cancelled", "network", "rejected", "storage", "unknown") },
) {}

interface ReserveOptions {
  readonly importId: string;
  readonly file: File;
  readonly partId?: string;
}

interface PutOptions {
  readonly uploadUrl: string;
  readonly file: File;
  readonly onProgress: (progress: number) => void;
}

export class SlackExportClient extends Effect.Service<SlackExportClient>()(
  "@reintersect/dashboard/slackImport/SlackExportClient",
  {
    dependencies: [SlackImportRPCClient.Default],
    effect: Effect.gen(function* () {
      const rpc = yield* SlackImportRPCClient;

      return {
        reserve: Effect.fn("slackExportClient.reserve")(function* ({
          importId,
          file,
          partId,
        }: ReserveOptions) {
          yield* Effect.annotateCurrentSpan({
            "slack_import.id": importId,
            "slack_import.part_bytes": file.size,
            "slack_import.resign": partId !== undefined,
          });

          return yield* rpc.ReserveSlackExportPart({
            importId,
            fileName: file.name,
            sizeBytes: file.size,
            partId,
          });
        }),
        put: Effect.fn("slackExportClient.put")(function* ({
          uploadUrl,
          file,
          onProgress,
        }: PutOptions) {
          yield* Effect.annotateCurrentSpan("slack_import.part_bytes", file.size);
          yield* Effect.tryPromise({
            try: (signal) =>
              putFile({
                url: uploadUrl,
                file: new File([file], file.name, { type: ZIP_CONTENT_TYPE }),
                signal,
                onProgress,
              }),
            catch: (error) => new SlackExportPutError({ category: uploadFailureCategory(error) }),
          });
        }),
        complete: Effect.fn("slackExportClient.complete")(function* (partId: string) {
          yield* Effect.annotateCurrentSpan("slack_import.part_id", partId);

          return yield* rpc.CompleteSlackExportPart({ partId });
        }),
      };
    }),
  },
) {}

export interface ExportReadinessOptions {
  readonly importId: string;
  readonly exportParts: ReadonlyArray<SlackImportExportPartRow>;
  readonly uploading: boolean;
}

export const exportReadyToStart = ({
  importId,
  exportParts,
  uploading,
}: ExportReadinessOptions) => {
  const parts = Array.filter(exportParts, (part) => part.importId === importId);

  return (
    !uploading &&
    Array.some(parts, (part) => Array.contains(UPLOADED_PART_STATUSES, part.status)) &&
    !Array.some(parts, (part) => part.status === "failed")
  );
};
