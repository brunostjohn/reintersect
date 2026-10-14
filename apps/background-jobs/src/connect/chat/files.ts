import type { ChatStagedAttachment } from "#connect/chat/types";
import type { CopyLocation } from "#connect/copies/types";
import { PrismaService } from "@reintersect/database";
import { Array, Effect } from "effect";
import { uploadPlacement } from "#connect/copies/placement";

const stagedUploadIds = (staged: ReadonlyArray<ChatStagedAttachment>) =>
  Array.getSomes(Array.map(staged, ({ fileUploadId }) => fileUploadId));

export interface AttachStagedOptions {
  readonly staged: ReadonlyArray<ChatStagedAttachment>;
  readonly teamId: string;
  readonly location: CopyLocation;
}

export const attachStaged = Effect.fn("connect.chat.attachStaged")(function* ({
  staged,
  teamId,
  location,
}: AttachStagedOptions) {
  const db = yield* PrismaService;

  yield* db.fileUpload.updateMany({
    where: { id: { in: stagedUploadIds(staged) }, status: "Pending" },
    data: { status: "Uploaded", ...uploadPlacement({ teamId, location }) },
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
