import type { UploadLocation } from "@reintersect/database/generatedClient";
import type { ChatStagedAttachment } from "#connect/chat/types";
import { PrismaService } from "@reintersect/database";
import { Array, Effect } from "effect";

const stagedUploadIds = (staged: ReadonlyArray<ChatStagedAttachment>) =>
  Array.getSomes(Array.map(staged, ({ fileUploadId }) => fileUploadId));

export interface AttachStagedOptions {
  readonly staged: ReadonlyArray<ChatStagedAttachment>;
  readonly uploadLocation: UploadLocation;
  readonly locationId: string;
}

export const attachStaged = Effect.fn("connect.chat.attachStaged")(function* ({
  staged,
  uploadLocation,
  locationId,
}: AttachStagedOptions) {
  const db = yield* PrismaService;

  yield* db.fileUpload.updateMany({
    where: { id: { in: stagedUploadIds(staged) }, status: "Pending" },
    data: { status: "Uploaded", uploadLocation, locationId },
  });
});

export const releaseStaged = Effect.fn("connect.chat.releaseStaged")(function* (
  staged: ReadonlyArray<ChatStagedAttachment>,
) {
  const db = yield* PrismaService;

  yield* db.fileUpload.updateMany({
    where: { id: { in: stagedUploadIds(staged) }, status: "Pending" },
    data: { status: "Cancelled" },
  });
});
