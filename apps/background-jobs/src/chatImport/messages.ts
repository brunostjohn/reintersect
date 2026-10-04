import { PrismaService } from "@reintersect/database";
import { Clock, Duration, Effect, Option } from "effect";
import { CHAT_IMPORT_MESSAGES_EXTRAS_WAIT } from "#chatImport/constants";
import { runDiscordArchiveImport } from "#chatImport/discord/archive/importParts";
import {
  deleteExportObject,
  fixMessagesWindow,
  markPartFailed,
  openExportPart,
} from "#chatImport/exportArchive";
import {
  beginMessagesTrack,
  completeMessagesIfDone,
  messagesGate,
} from "#chatImport/messagesTrack";
import { failureCodeFor, loadActiveImport } from "#chatImport/runState";
import { ChatImportScheduling } from "#chatImport/scheduling";
import { importPart } from "#chatImport/slack/messagePart";

const keepsExport = (importId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.chatImport.findUnique({ where: { id: importId }, select: { keepExport: true } }).pipe(
      Effect.map((row) =>
        Option.fromNullable(row).pipe(
          Option.map(({ keepExport }) => keepExport),
          Option.getOrElse(() => true),
        ),
      ),
    ),
  );

export const runChatImportMessages = Effect.fn("chatImport.runMessages")(function* (
  partId: string,
) {
  const db = yield* PrismaService;
  const scheduling = yield* ChatImportScheduling;

  const part = Option.fromNullable(
    yield* db.chatImportExportPart.findUnique({ where: { id: partId } }),
  );

  if (Option.isNone(part)) return;

  const { importId } = part.value;
  const active = yield* loadActiveImport(importId);

  if (Option.isNone(active)) return;
  if (part.value.status === "imported") return yield* completeMessagesIfDone(importId);

  const chatImport = active.value;
  const gate = messagesGate(chatImport);

  if (gate === "stop") return;

  if (gate !== "proceed") {
    yield* Effect.annotateCurrentSpan({ "slack_import.messages.waiting": gate });

    return yield* scheduling.messages(partId, {
      delayMs: Duration.toMillis(CHAT_IMPORT_MESSAGES_EXTRAS_WAIT),
    });
  }

  if (chatImport.provider === "discord") return yield* runDiscordArchiveImport({ importId });

  const claimed = yield* db.chatImportExportPart.updateMany({
    where: { id: partId, status: { in: ["inspected", "importing"] } },
    data: { status: "importing" },
  });

  if (claimed.count === 0) return;

  yield* beginMessagesTrack(importId);

  const window = yield* fixMessagesWindow({
    imported: chatImport,
    uploadedAt: part.value.uploadedAt,
  });
  const invalid = (error: unknown) =>
    markPartFailed({ partId, code: failureCodeFor(error) }).pipe(Effect.as(false));
  const imported = yield* Effect.scoped(
    Effect.gen(function* () {
      const archive = yield* openExportPart(part.value.objectKey);

      yield* importPart({
        chatImport,
        partId,
        channelCursor: part.value.channelCursor,
        archive,
        window,
      });
    }),
  ).pipe(
    Effect.as(true),
    Effect.catchTags({
      ZipOpenError: invalid,
      ZipEntryReadError: invalid,
      ZipEntryTooLargeError: invalid,
      ExportDecodeError: invalid,
      ExportManifestMissingError: invalid,
    }),
  );

  yield* Effect.when(
    Effect.gen(function* () {
      const finishedAt = yield* Clock.currentTimeMillis;

      yield* db.chatImportExportPart.update({
        where: { id: partId },
        data: { status: "imported", importedAt: new Date(finishedAt), channelCursor: null },
      });
      yield* Effect.unlessEffect(
        Effect.gen(function* () {
          yield* deleteExportObject(part.value.objectKey);
          yield* db.chatImportExportPart.update({
            where: { id: partId },
            data: { objectDeletedAt: new Date(finishedAt) },
          });
        }),
        keepsExport(importId),
      );
    }),
    () => imported,
  );
  yield* completeMessagesIfDone(importId);
});
