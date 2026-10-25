import type { StagedUploadKind, StagedUploads } from "@reintersect/database/browser";
import type {
  ChatAttachmentKind,
  ChatUploadSource,
} from "$lib/components/circleChat/composer/types";
import type { StagedEntry, StagedEntryFile } from "./types";
import { m } from "@reintersect/copy/messages";
import { Array, Option } from "effect";
import { ChatUpload } from "$lib/components/circleChat/composer/chatUpload.svelte";
import { stagedFileNode } from "./stagedContent";

const isFailedFile = ({ failed }: StagedEntryFile) => failed === true;

const stagedKind = (kind: ChatAttachmentKind): StagedUploadKind =>
  kind === "longText" ? "file" : kind;

export const entryFilesOf = (uploads: ReadonlyArray<ChatUpload>) =>
  Array.map(
    uploads,
    ({ source, node, durationMs }): StagedEntryFile => ({
      localId: source.localId,
      kind: source.kind,
      blob: source.file,
      fileName: source.fileName,
      mimeType: source.mimeType,
      fileSize: source.fileSize,
      excerpt: source.excerpt,
      lineCount: source.lineCount,
      durationMs,
      voice: source.voice,
      node,
    }),
  );

export const stagedUploadsOf = (
  files: ReadonlyArray<StagedEntryFile>,
  deviceId: string,
): StagedUploads =>
  Array.map(files, ({ localId, kind, fileName, mimeType, fileSize, durationMs, voice }) => ({
    localId,
    kind: stagedKind(kind),
    fileName,
    mimeType,
    size: fileSize,
    deviceId,
    ...(durationMs === undefined ? {} : { durationMs: Math.round(durationMs) }),
    ...(voice === undefined ? {} : { peaks: [...voice.peaks] }),
  }));

const sourceOf = (file: StagedEntryFile): ChatUploadSource => ({
  localId: file.localId,
  kind: file.kind,
  file: new File([file.blob], file.fileName, { type: file.mimeType }),
  fileName: file.fileName,
  mimeType: file.mimeType,
  fileSize: file.fileSize,
  previewUrl: file.kind === "image" ? URL.createObjectURL(file.blob) : undefined,
  excerpt: file.excerpt,
  lineCount: file.lineCount,
  voice: file.voice,
});

export const heldUploadsOf = ({ files }: StagedEntry) =>
  Array.map(files, (file) => new ChatUpload(sourceOf(file), file.node));

export const composerUploadsOf = ({ files }: StagedEntry, keep: "uploaded" | "all") =>
  Array.filterMap(files, (file) => {
    const node = stagedFileNode(file);

    if (keep === "uploaded" && Option.isNone(node)) return Option.none();

    return Option.some(new ChatUpload(sourceOf(file), Option.getOrUndefined(node)));
  });

export const stagedFailureMessage = ({ memo, files }: Pick<StagedEntry, "memo" | "files">) => {
  const failedFiles = Array.filter(files, isFailedFile);
  const [only] = failedFiles;

  if (memo) return m.voice_memos_send_failed();
  if (only !== undefined && failedFiles.length === 1) {
    return m.circle_chat_composer_upload_failed_one({ fileName: only.fileName });
  }

  return m.circle_chat_composer_upload_failed_many({ count: failedFiles.length });
};

export const sendFailedMessage = ({ target }: Pick<StagedEntry, "target">) =>
  target.kind === "circle" ? m.circle_chat_composer_send_failed() : m.dms_chat_send_failed();

export const hasFailedFiles = ({ files }: Pick<StagedEntry, "files">) =>
  Array.some(files, isFailedFile);

export const isUploadSettled = ({ status }: ChatUpload) =>
  status === "uploaded" || status === "failed";

export const releaseUploads = (uploads: ReadonlyArray<ChatUpload>) => {
  for (const upload of uploads) {
    upload.abort();
    upload.revoke();
  }
};
