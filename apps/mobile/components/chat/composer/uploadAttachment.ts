import type { ChatComposerAttachment } from "./chatAttachmentQueue";
import { Effect, Schema } from "effect";
import { manipulateAsync, SaveFormat } from "expo-image-manipulator";
import { APIClient } from "@/lib/effect/api";
import { MAX_UPLOAD_DIMENSION } from "@/lib/uploads";
import { fileUploadNode, imageUploadNode } from "./chatUploadNodes";

export class ChatAttachmentPrepareError extends Schema.TaggedError<ChatAttachmentPrepareError>()(
  "ChatAttachmentPrepareError",
  {},
) {}

const JPEG_QUALITY = 0.8;

const resizeActions = ({ width, height }: ChatComposerAttachment) => {
  if (width === undefined || height === undefined) return [];
  if (Math.max(width, height) <= MAX_UPLOAD_DIMENSION) return [];

  return [
    width >= height
      ? { resize: { width: MAX_UPLOAD_DIMENSION } }
      : { resize: { height: MAX_UPLOAD_DIMENSION } },
  ];
};

const preparedImage = (item: ChatComposerAttachment) =>
  Effect.tryPromise({
    try: () =>
      manipulateAsync(item.uri, resizeActions(item), {
        compress: JPEG_QUALITY,
        format: SaveFormat.JPEG,
      }),
    catch: () => new ChatAttachmentPrepareError(),
  }).pipe(Effect.map(({ uri }) => ({ uri, mimeType: "image/jpeg" })));

export const uploadAttachment = Effect.fn("chatComposer.uploadAttachment")(function* (
  item: ChatComposerAttachment,
) {
  const client = yield* APIClient;

  yield* Effect.annotateCurrentSpan({
    "attachment.kind": item.kind,
    "attachment.size": item.fileSize,
  });

  const prepared =
    item.kind === "image" ? yield* preparedImage(item) : { uri: item.uri, mimeType: item.mimeType };
  const payload = new FormData();
  payload.append("file", {
    name: item.fileName,
    type: prepared.mimeType,
    uri: prepared.uri,
  } as unknown as Blob);

  const { id } = yield* client.Files.upload({ payload });
  const uploaded = {
    id,
    fileName: item.fileName,
    mimeType: item.mimeType,
    fileSize: item.fileSize,
  };

  return item.kind === "image"
    ? imageUploadNode(uploaded)
    : fileUploadNode(uploaded, { pages: null, preview: item.preview ?? null });
});
