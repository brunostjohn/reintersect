import type { ImagePickerAsset } from "expo-image-picker";
import type { PickedImageAsset } from "@/hooks/useImageAttachments";
import type { ChatAttachmentSource } from "./chatAttachmentQueue";
import { createId } from "@paralleldrive/cuid2";
import { m } from "@reintersect/copy/messages";
import { Effect } from "effect";
import * as DocumentPicker from "expo-document-picker";
import { Directory, File, Paths } from "expo-file-system";
import * as ImagePicker from "expo-image-picker";
import { sanitizeFileName } from "@/lib/uploads";

const PASTED_TEXT_DIRECTORY = "pasted-text";

const PASTED_TEXT_MIME_TYPE = "text/plain";

const padded = (value: number) => `${value}`.padStart(2, "0");

const attachmentTimestamp = () => {
  const at = new Date();
  const date = `${at.getFullYear()}-${padded(at.getMonth() + 1)}-${padded(at.getDate())}`;
  const time = `${padded(at.getHours())}-${padded(at.getMinutes())}-${padded(at.getSeconds())}`;

  return `${date} ${time}`;
};

const imageSource = (asset: ImagePickerAsset) => ({
  uri: asset.uri,
  fileName: sanitizeFileName(asset.fileName ?? `image-${createId()}.jpg`),
  mimeType: asset.mimeType ?? "image/jpeg",
  fileSize: asset.fileSize ?? 0,
  width: asset.width,
  height: asset.height,
});

export const pickedPhotoSource = ({ uri, width, height, fileName }: PickedImageAsset) => ({
  uri,
  fileName: sanitizeFileName(fileName ?? `image-${createId()}.jpg`),
  mimeType: "image/jpeg",
  fileSize: 0,
  width,
  height,
});

const documentSource = (asset: DocumentPicker.DocumentPickerAsset) => ({
  uri: asset.uri,
  fileName: sanitizeFileName(asset.name),
  mimeType: asset.mimeType ?? "application/octet-stream",
  fileSize: asset.size ?? 0,
});

export const pickLibraryImages = async (limit: number) => {
  const result = await ImagePicker.launchImageLibraryAsync({
    allowsMultipleSelection: true,
    exif: false,
    mediaTypes: ["images"],
    quality: 1,
    selectionLimit: limit,
  });

  return result.canceled ? [] : result.assets.map(imageSource);
};

export const pickDocuments = async () => {
  const result = await DocumentPicker.getDocumentAsync({ multiple: true });

  return result.canceled ? [] : result.assets.map(documentSource);
};

export const pastedTextSource = (text: string) =>
  Effect.try(() => {
    const directory = new Directory(Paths.cache, PASTED_TEXT_DIRECTORY);
    directory.create({ intermediates: true, idempotent: true });
    const file = new File(directory, `${createId()}.txt`);
    file.create();
    file.write(text);

    return {
      uri: file.uri,
      fileName: m.agents_attachment_pasted_text_file_name({ timestamp: attachmentTimestamp() }),
      mimeType: PASTED_TEXT_MIME_TYPE,
      fileSize: file.size,
    } satisfies ChatAttachmentSource;
  }).pipe(Effect.option, Effect.runSync);

export const discardPastedText = (uri: string) =>
  Effect.try(() => new File(uri).delete()).pipe(Effect.ignore, Effect.runSync);

export interface PastedImage {
  readonly uri: string;
  readonly type: string;
  readonly width: number;
  readonly height: number;
}

export const pastedImageSource = ({ uri, type, width, height }: PastedImage) => ({
  uri,
  fileName: `image-${createId()}.jpg`,
  mimeType: type,
  fileSize: 0,
  width,
  height,
});
