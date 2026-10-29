import type { FilePreviewKind } from "@reintersect/effect/types/filePreviewKind";
import type { FilePreviewFailureReason, FilePreviewSource, FilePreviewTrigger } from "./types.ts";
import { getContext, setContext } from "svelte";

const FILE_PREVIEW_ANALYTICS_CONTEXT = "@reintersect/ui/file-preview-analytics";

export type FilePreviewOutcome =
  | {
      event: "file_preview_opened";
      properties: { kind: FilePreviewKind; source: FilePreviewSource; trigger: FilePreviewTrigger };
    }
  | {
      event: "file_preview_failed";
      properties: {
        kind: FilePreviewKind;
        source: FilePreviewSource;
        reason: FilePreviewFailureReason | "download";
      };
    };

export type FilePreviewAnalytics = (outcome: FilePreviewOutcome) => void;

const reportedOpens = new Set<string>();

export const setFilePreviewAnalytics = (callback: FilePreviewAnalytics) =>
  setContext(FILE_PREVIEW_ANALYTICS_CONTEXT, callback);

export const getFilePreviewAnalytics = () =>
  getContext<FilePreviewAnalytics | undefined>(FILE_PREVIEW_ANALYTICS_CONTEXT);

export const reportFilePreviewOutcome = (
  callback: FilePreviewAnalytics | undefined,
  outcome: FilePreviewOutcome,
) => {
  try {
    callback?.(outcome);
  } catch {
    return;
  }
};

export const reportOpenedOnce = (
  key: string,
  callback: FilePreviewAnalytics | undefined,
  outcome: Extract<FilePreviewOutcome, { event: "file_preview_opened" }>,
) => {
  if (reportedOpens.has(key)) return;

  reportedOpens.add(key);
  reportFilePreviewOutcome(callback, outcome);
};
