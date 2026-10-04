import { PrismaService } from "@reintersect/database";
import { Array, Clock, Effect, Option, Order, pipe } from "effect";
import { discordExportFailureCode } from "#chatImport/discord/archive/failure";
import { importArchiveHistory } from "#chatImport/discord/archive/history";
import { fixMessagesWindow, markPartFailed } from "#chatImport/exportArchive";
import { beginMessagesTrack, completeMessagesIfDone } from "#chatImport/messagesTrack";
import { loadActiveImport } from "#chatImport/runState";

interface ImportingPart {
  readonly channelCursor: string | null;
  readonly uploadedAt: Date | null;
}

const resumeCursor = (importing: ReadonlyArray<ImportingPart>) =>
  pipe(
    Option.all(Array.map(importing, ({ channelCursor }) => Option.fromNullable(channelCursor))),
    Option.flatMap((cursors) =>
      Array.match(cursors, {
        onEmpty: () => Option.none<string>(),
        onNonEmpty: (present) => Option.some(Array.min(present, Order.string)),
      }),
    ),
  );

const firstUpload = (importing: ReadonlyArray<ImportingPart>) =>
  pipe(
    Array.filterMap(importing, ({ uploadedAt }) => Option.fromNullable(uploadedAt)),
    Array.match({
      onEmpty: () => null,
      onNonEmpty: (dates) => Array.min(dates, Order.Date),
    }),
  );

interface RunDiscordArchiveImportOptions {
  readonly importId: string;
}

export const runDiscordArchiveImport = Effect.fn("chatImport.discord.runArchiveImport")(function* ({
  importId,
}: RunDiscordArchiveImportOptions) {
  const db = yield* PrismaService;

  const active = yield* loadActiveImport(importId);

  if (Option.isNone(active)) return;

  const imported = active.value;
  const claimed = yield* db.chatImportExportPart.updateMany({
    where: { importId, status: { in: ["inspected", "importing"] } },
    data: { status: "importing" },
  });

  if (claimed.count === 0) return yield* completeMessagesIfDone(importId);

  yield* beginMessagesTrack(importId);

  const parts = yield* db.chatImportExportPart.findMany({
    where: { importId, status: { in: ["importing", "imported"] }, objectDeletedAt: null },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    select: {
      id: true,
      objectKey: true,
      fileName: true,
      status: true,
      channelCursor: true,
      uploadedAt: true,
    },
  });
  const importing = Array.filter(parts, ({ status }) => status === "importing");
  const window = yield* fixMessagesWindow({ imported, uploadedAt: firstUpload(importing) });
  const invalid = (error: unknown) =>
    Effect.forEach(
      importing,
      ({ id }) => markPartFailed({ partId: id, code: discordExportFailureCode(error) }),
      { discard: true },
    ).pipe(Effect.as(false));
  const finished = yield* importArchiveHistory({
    imported,
    parts,
    cursor: resumeCursor(importing),
    window,
  }).pipe(
    Effect.scoped,
    Effect.as(true),
    Effect.catchTags({
      ZipOpenError: invalid,
      ZipEntryReadError: invalid,
      ZipEntryTooLargeError: invalid,
      DceExportDecodeError: invalid,
      DceExportMissingError: invalid,
      DceMarkdownRenderedError: invalid,
    }),
  );

  yield* Effect.when(
    Effect.flatMap(Clock.currentTimeMillis, (now) =>
      db.chatImportExportPart.updateMany({
        where: { id: { in: Array.map(importing, ({ id }) => id) }, status: "importing" },
        data: { status: "imported", importedAt: new Date(now), channelCursor: null },
      }),
    ),
    () => finished,
  );
  yield* completeMessagesIfDone(importId);
});
