import { PrismaService } from "@reintersect/database";
import { Effect, Option } from "effect";
import { partMarkerNoun } from "#assets/partKinds";

export interface AttachmentTextFile {
  readonly id: string;
  readonly fileName: string;
}

export const loadAttachmentText = Effect.fn("codingWorkspace.loadAttachmentText")(function* (
  file: AttachmentTextFile,
) {
  const db = yield* PrismaService;

  const [parts, upload] = yield* Effect.all([
    db.fileUploadPart.findMany({
      where: { fileUploadId: file.id },
      orderBy: { index: "asc" },
      select: { kind: true, label: true, text: true },
    }),
    db.fileUpload.findUnique({
      where: { id: file.id },
      select: { derivative: { select: { summaryShort: true } } },
    }),
  ]);

  if (parts.length === 0) return Option.none<string>();

  const heading = Option.fromNullable(upload?.derivative?.summaryShort).pipe(
    Option.map((summary) => summary.trim()),
    Option.filter((summary) => summary !== ""),
    Option.map((summary) => `# ${file.fileName}: ${summary}`),
  );
  const body = parts.map(({ kind, label, text }) => `[${partMarkerNoun(kind)} ${label}]\n${text}`);

  return Option.some(`${[...Option.toArray(heading), ...body].join("\n\n")}\n`);
});
