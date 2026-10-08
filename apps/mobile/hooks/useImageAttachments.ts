import type { JSONContent } from "@tiptap/core";
import type { KlipyGif } from "@/lib/gifs/types";
import { createId } from "@paralleldrive/cuid2";
import * as Sentry from "@sentry/react-native";
import { useMutation } from "@tanstack/react-query";
import { Effect, Option, Schema } from "effect";
import { manipulateAsync, SaveFormat } from "expo-image-manipulator";
import * as ImagePicker from "expo-image-picker";
import Storage from "expo-sqlite/kv-store";
import { useEffect, useState } from "react";
import { APIClient } from "@/lib/effect/api";
import { eq } from "@/lib/effect/client";
import { MAX_UPLOAD_DIMENSION, sanitizeFileName } from "@/lib/uploads";

export type ImageAttachmentStatus = "uploading" | "uploaded" | "error";

export const MAX_IMAGE_ATTACHMENTS = 8;

export interface PickedImageAsset {
  uri: string;
  width: number;
  height: number;
  fileName?: string | null;
}

export interface ImageAttachment {
  localId: string;
  uri: string;
  width: number;
  height: number;
  fileName: string;
  status: ImageAttachmentStatus;
  uploadId?: string;
  remoteSrc?: string;
}

const UploadedAttachmentSchema = Schema.Struct({
  localId: Schema.String,
  uri: Schema.String,
  width: Schema.Number,
  height: Schema.Number,
  fileName: Schema.String,
  status: Schema.Literal("uploaded"),
  uploadId: Schema.optional(Schema.String),
  remoteSrc: Schema.optional(Schema.String),
});

const StoredAttachmentsSchema = Schema.parseJson(Schema.Array(UploadedAttachmentSchema));

interface UseImageAttachmentsOptions {
  draftKey?: string;
}

const isSendable = (attachment: ImageAttachment) =>
  attachment.status === "uploaded" && (attachment.uploadId ?? attachment.remoteSrc) !== undefined;

const imageNode = (attachment: ImageAttachment): JSONContent => ({
  attrs: {
    alt: attachment.remoteSrc === undefined ? null : attachment.fileName,
    blurhash: null,
    height: attachment.height,
    id: attachment.uploadId ?? null,
    src: attachment.remoteSrc ?? attachment.uploadId,
    title: attachment.remoteSrc === undefined ? attachment.fileName : null,
    width: attachment.width,
  },
  type: "image",
});

const uploadFile = Effect.fnUntraced(function* (payload: FormData) {
  const client = yield* APIClient;
  return yield* client.Files.upload({ payload });
});

export const useImageAttachments = ({ draftKey }: UseImageAttachmentsOptions = {}) => {
  const [attachments, setAttachments] = useState<ImageAttachment[]>(() => {
    if (!draftKey) return [];
    try {
      const stored = Storage.getItemSync(draftKey);
      if (!stored) return [];
      const decoded = Schema.decodeUnknownOption(StoredAttachmentsSchema)(stored);
      return Option.getOrElse(decoded, () => []).map((attachment) => ({ ...attachment }));
    } catch (error) {
      Sentry.captureException(error);
      return [];
    }
  });

  useEffect(() => {
    if (!draftKey) return;
    try {
      const uploaded = attachments.filter(isSendable);
      if (uploaded.length) Storage.setItemSync(draftKey, JSON.stringify(uploaded));
      else Storage.removeItemSync(draftKey);
    } catch (error) {
      Sentry.captureException(error);
    }
  }, [attachments, draftKey]);

  const uploadMutation = useMutation(
    eq.mutationOptions({ mutationFn: uploadFile, mutationKey: ["uploadFile"] }),
  );

  const { mutateAsync: upload } = uploadMutation;

  const updateAttachment = (localId: string, patch: Partial<ImageAttachment>) => {
    setAttachments((current) =>
      current.map((attachment) =>
        attachment.localId === localId ? { ...attachment, ...patch } : attachment,
      ),
    );
  };

  const uploadAttachment = async ({ fileName, localId, uri }: ImageAttachment) => {
    try {
      const payload = new FormData();
      payload.append("file", { name: fileName, type: "image/jpeg", uri } as unknown as Blob);
      const { id } = await upload(payload);
      updateAttachment(localId, { status: "uploaded", uploadId: id });
    } catch (error) {
      Sentry.captureException(error);
      updateAttachment(localId, { status: "error" });
    }
  };

  const addAsset = async (asset: PickedImageAsset) => {
    const localId = createId();
    const fileName = sanitizeFileName(asset.fileName ?? `image-${localId}.jpg`);

    try {
      const longestSide = Math.max(asset.width, asset.height);
      const resize =
        asset.width >= asset.height
          ? { resize: { width: MAX_UPLOAD_DIMENSION } }
          : { resize: { height: MAX_UPLOAD_DIMENSION } };
      const resized = await manipulateAsync(
        asset.uri,
        longestSide > MAX_UPLOAD_DIMENSION ? [resize] : [],
        { compress: 0.8, format: SaveFormat.JPEG },
      );
      const attachment: ImageAttachment = {
        fileName,
        height: resized.height,
        localId,
        status: "uploading",
        uri: resized.uri,
        width: resized.width,
      };

      setAttachments((current) => [...current, attachment]);
      await uploadAttachment(attachment);
    } catch (error) {
      Sentry.captureException(error);
    }
  };

  const retryAttachment = (localId: string) => {
    const failed = attachments.find(
      (attachment) => attachment.localId === localId && attachment.status === "error",
    );
    if (!failed) return;
    updateAttachment(localId, { status: "uploading" });
    void uploadAttachment(failed);
  };

  const addAssets = async (assets: PickedImageAsset[]) => {
    await Promise.all(assets.map(addAsset));
  };

  const pickImages = async () => {
    const result = await ImagePicker.launchImageLibraryAsync({
      allowsMultipleSelection: true,
      exif: false,
      mediaTypes: ["images"],
      quality: 1,
      selectionLimit: MAX_IMAGE_ATTACHMENTS,
    });
    if (result.canceled) return;
    await addAssets(result.assets);
  };

  const addGif = (gif: KlipyGif) =>
    setAttachments((current) => [
      ...current,
      {
        fileName: gif.title,
        height: gif.file.hd.gif.height,
        localId: createId(),
        remoteSrc: gif.file.hd.gif.url,
        status: "uploaded",
        uri: gif.file.sm.gif.url,
        width: gif.file.hd.gif.width,
      },
    ]);

  const removeAttachment = (localId: string) => {
    setAttachments((current) => current.filter((attachment) => attachment.localId !== localId));
  };

  const reset = () => {
    if (draftKey) {
      try {
        Storage.removeItemSync(draftKey);
      } catch (error) {
        Sentry.captureException(error);
      }
    }
    setAttachments([]);
  };

  const restore = (restored: readonly ImageAttachment[]) =>
    setAttachments((current) => (current.length === 0 ? [...restored] : current));

  const ready = attachments.every((attachment) => attachment.status === "uploaded");
  const failed = attachments.some((attachment) => attachment.status === "error");

  const buildImageNodes = () => attachments.filter(isSendable).map(imageNode);

  return {
    addAssets,
    addGif,
    attachments,
    buildImageNodes,
    failed,
    pickImages,
    ready,
    removeAttachment,
    reset,
    restore,
    retryAttachment,
  };
};

export type ImageAttachmentsController = ReturnType<typeof useImageAttachments>;
