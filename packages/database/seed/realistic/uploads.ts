import type { Prisma } from "@reintersect/database/generatedClient";
import type { DocumentUpload } from "./document";
import type { FiledMessage } from "./instancePlan";
import type { InstanceContext } from "./messages";
import { Array, Option } from "effect";

const FILE_TYPES = {
  image: { mimeType: "image/png", size: 216_000, extension: "png", node: "image" },
  gif: { mimeType: "image/gif", size: 157_000, extension: "gif", node: "image" },
  video: { mimeType: "video/quicktime", size: 18_960_000, extension: "mov", node: "file" },
  file: { mimeType: "application/pdf", size: 394_000, extension: "pdf", node: "file" },
  doc: {
    mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    size: 12_700,
    extension: "docx",
    node: "file",
  },
} as const;

const IMAGE_WIDTH = 1200;
const IMAGE_HEIGHT = 675;

export const messageUploads = (context: InstanceContext, message: FiledMessage) =>
  Array.map(message.attachments, (attachment, index): DocumentUpload => {
    const type = FILE_TYPES[attachment.kind];
    const id = context.id(`upload:${message.scriptId}:${index}`);
    const fileName = attachment.name ?? `${attachment.kind}-${index + 1}.${type.extension}`;

    return {
      id,
      kind: type.node,
      url:
        type.node === "image"
          ? `https://picsum.photos/seed/${id}/${IMAGE_WIDTH}/${IMAGE_HEIGHT}`
          : `https://placehold.co/${fileName}`,
      fileName,
      mimeType: type.mimeType,
      fileSize: type.size,
      width: type.node === "image" ? IMAGE_WIDTH : null,
      height: type.node === "image" ? IMAGE_HEIGHT : null,
    };
  });

export interface UploadRowOptions {
  readonly context: InstanceContext;
  readonly message: FiledMessage;
  readonly upload: DocumentUpload;
}

export const uploadRow = ({
  context,
  message,
  upload,
}: UploadRowOptions): Prisma.FileUploadCreateManyInput => ({
  id: upload.id,
  fileName: upload.fileName,
  mimeType: upload.mimeType,
  fileSize: upload.fileSize,
  memberId: Option.getOrThrow(message.memberId),
  uploadLocation: "Comment",
  locationId: message.id,
  bucket: "seed-fixtures",
  objectUrl: upload.url,
  status: "Uploaded",
  width: upload.width,
  height: upload.height,
  teamId: context.teamId,
  commentId: message.id,
  createdAt: new Date(message.createdAt),
  updatedAt: new Date(message.createdAt),
});
