import { createId } from "@paralleldrive/cuid2";
import { BRUNO_MEMBER_ID, type FileUpload, PrismaService } from "@reintersect/database";
import { Effect } from "effect";

export const createFileUpload = Effect.fn("test.createFileUpload")(function* (
  overrides: Partial<FileUpload> = {},
) {
  const db = yield* PrismaService;

  return yield* db.fileUpload.create({
    data: {
      id: createId(),
      fileName: "test.pdf",
      mimeType: "application/pdf",
      fileSize: 1024,
      memberId: BRUNO_MEMBER_ID,
      bucket: "aphrodite",
      objectUrl: `test/files/${createId()}`,
      status: "Uploaded",
      ...overrides,
    },
  });
});
