import type { JSONContent } from "@tiptap/core";
import { createId } from "@paralleldrive/cuid2";
import * as Sentry from "@sentry/react-native";
import { useMutation } from "@tanstack/react-query";
import { Effect, Option, Schema } from "effect";
import * as DocumentPicker from "expo-document-picker";
import Storage from "expo-sqlite/kv-store";
import { useEffect, useState } from "react";
import { APIClient } from "@/lib/effect/api";
import { eq } from "@/lib/effect/client";
import { sanitizeFileName } from "@/lib/uploads";

export interface FileAttachment {
  localId: string;
  uri: string;
  name: string;
  mimeType: string;
  size: number;
  status: "uploading" | "uploaded" | "error";
  uploadId?: string;
}

export interface FileAttachmentSource {
  readonly uri: string;
  readonly fileName: string;
  readonly mimeType: string;
  readonly fileSize: number;
}

const UploadedFileSchema = Schema.Struct({
  localId: Schema.String,
  uri: Schema.String,
  name: Schema.String,
  mimeType: Schema.String,
  size: Schema.Number,
  status: Schema.Literal("uploaded"),
  uploadId: Schema.String,
});

const StoredFilesSchema = Schema.parseJson(Schema.Array(UploadedFileSchema));

const uploadFile = Effect.fnUntraced(function* (payload: FormData) {
  const client = yield* APIClient;
  return yield* client.Files.upload({ payload });
});

interface UseFileAttachmentsOptions {
  draftKey?: string;
}

export const useFileAttachments = ({ draftKey }: UseFileAttachmentsOptions = {}) => {
  const [files, setFiles] = useState<FileAttachment[]>(() => {
    if (!draftKey) return [];
    try {
      const stored = Storage.getItemSync(draftKey);
      if (!stored) return [];
      const decoded = Schema.decodeUnknownOption(StoredFilesSchema)(stored);
      return Option.getOrElse(decoded, () => []).map((file) => ({ ...file }));
    } catch (error) {
      Sentry.captureException(error);
      return [];
    }
  });
  const uploadMutation = useMutation(
    eq.mutationOptions({ mutationFn: uploadFile, mutationKey: ["uploadFileAttachment"] }),
  );

  useEffect(() => {
    if (!draftKey) return;
    try {
      const uploaded = files.filter((file) => file.status === "uploaded" && file.uploadId);
      if (uploaded.length) Storage.setItemSync(draftKey, JSON.stringify(uploaded));
      else Storage.removeItemSync(draftKey);
    } catch (error) {
      Sentry.captureException(error);
    }
  }, [files, draftKey]);

  const setStatus = (localId: string, patch: Partial<FileAttachment>) =>
    setFiles((current) =>
      current.map((entry) => (entry.localId === localId ? { ...entry, ...patch } : entry)),
    );

  const uploadEntry = async ({ localId, mimeType, name, uri }: FileAttachment) => {
    try {
      const payload = new FormData();
      payload.append("file", { name, type: mimeType, uri } as unknown as Blob);
      const { id } = await uploadMutation.mutateAsync(payload);
      setStatus(localId, { status: "uploaded", uploadId: id });
    } catch (error) {
      Sentry.captureException(error);
      setStatus(localId, { status: "error" });
    }
  };

  const addSource = async ({ uri, fileName, mimeType, fileSize }: FileAttachmentSource) => {
    const file: FileAttachment = {
      localId: createId(),
      uri,
      name: sanitizeFileName(fileName),
      mimeType,
      size: fileSize,
      status: "uploading",
    };
    setFiles((current) => [...current, file]);
    await uploadEntry(file);
  };

  const addSources = async (sources: ReadonlyArray<FileAttachmentSource>) => {
    await Promise.all(sources.map(addSource));
  };

  const retryFile = (localId: string) => {
    const failed = files.find((file) => file.localId === localId && file.status === "error");
    if (!failed) return;
    setStatus(localId, { status: "uploading" });
    void uploadEntry(failed);
  };

  const pickFiles = async () => {
    const result = await DocumentPicker.getDocumentAsync({ multiple: true });
    if (result.canceled) return;
    await addSources(
      result.assets.map((asset) => ({
        uri: asset.uri,
        fileName: asset.name,
        mimeType: asset.mimeType ?? "application/octet-stream",
        fileSize: asset.size ?? 0,
      })),
    );
  };

  const removeFile = (localId: string) =>
    setFiles((current) => current.filter((file) => file.localId !== localId));

  const reset = () => {
    if (draftKey) {
      try {
        Storage.removeItemSync(draftKey);
      } catch (error) {
        Sentry.captureException(error);
      }
    }
    setFiles([]);
  };

  const restore = (restored: readonly FileAttachment[]) =>
    setFiles((current) => (current.length === 0 ? [...restored] : current));

  const storedMatches = (expectedUploadIds: readonly string[]) => {
    if (!draftKey) return false;
    try {
      const stored = Storage.getItemSync(draftKey);
      const decoded = stored
        ? Schema.decodeUnknownOption(StoredFilesSchema)(stored)
        : Option.some([]);
      if (Option.isNone(decoded)) return false;
      const currentIds = decoded.value.map((file) => file.uploadId);
      return (
        currentIds.length === expectedUploadIds.length &&
        currentIds.every((id, index) => id === expectedUploadIds[index])
      );
    } catch (error) {
      Sentry.captureException(error);
      return false;
    }
  };

  const clearStoredIfUnchanged = (expectedUploadIds: readonly string[]) => {
    if (!(draftKey && storedMatches(expectedUploadIds))) return false;
    try {
      Storage.removeItemSync(draftKey);
      return true;
    } catch (error) {
      Sentry.captureException(error);
      return false;
    }
  };

  const buildFileNodes = (): JSONContent[] =>
    files.flatMap((file) =>
      file.status === "uploaded" && file.uploadId
        ? [
            {
              type: "file",
              attrs: { id: file.uploadId, title: file.name, type: file.mimeType, size: file.size },
            },
          ]
        : [],
    );

  return {
    files,
    pickFiles,
    addSources,
    removeFile,
    reset,
    restore,
    storedMatches,
    clearStoredIfUnchanged,
    buildFileNodes,
    retryFile,
    failed: files.some((file) => file.status === "error"),
    ready: files.every((file) => file.status === "uploaded"),
  };
};

export type FileAttachmentsController = ReturnType<typeof useFileAttachments>;
