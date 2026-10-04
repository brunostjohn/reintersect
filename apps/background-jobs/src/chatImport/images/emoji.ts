import type { EmojiDownload, EmojiEntry, ResolvedEmojiManifest } from "#chatImport/images/types";
import type { ChatImportRow } from "#chatImport/types";
import { createHash } from "node:crypto";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { S3Service } from "@reintersect/effect/services";
import { isStandardEmojiShortcode } from "@reintersect/tiptap/isomorphic/emoji";
import { Array, Effect, Either, Option, Record } from "effect";
import { CHAT_IMPORT_EMOJI_CONCURRENCY } from "#chatImport/constants";
import { importAnalyticsSession } from "#chatImport/runState";
import { ImageTransformScheduler } from "#services/imageTransformScheduling";

export const importedEmojiId = (importId: string, sourceName: string) =>
  `e${createHash("sha256").update(`${importId}/${sourceName}`).digest("hex").slice(0, 24)}`;

interface ImportEmojiRowOptions<E, R> {
  readonly imported: ChatImportRow;
  readonly entry: EmojiEntry;
  readonly download: EmojiDownload<E, R>;
}

const importEmojiRow = Effect.fn("chatImport.importEmojiRow")(function* <E, R>({
  imported,
  entry,
  download,
}: ImportEmojiRowOptions<E, R>) {
  const db = yield* PrismaService;
  const s3 = yield* S3Service;
  const transforms = yield* ImageTransformScheduler;

  if (isStandardEmojiShortcode(entry.name)) return "standard" as const;

  const id = importedEmojiId(imported.id, entry.sourceName);
  const own = yield* db.customEmoji.findUnique({
    where: { id },
    select: { image: true, imageTransformedAt: true, deletedAt: true },
  });

  if (own !== null) {
    yield* transforms
      .scheduleTransform({ _tag: "emoji", id }, own.image)
      .pipe(Effect.when(() => own.imageTransformedAt === null && own.deletedAt === null));

    return "imported" as const;
  }

  const taken = yield* db.customEmoji.findFirst({
    where: { organizationId: imported.organizationId, activeName: entry.name },
    select: { id: true },
  });

  if (taken !== null) return "exists" as const;

  const downloaded = yield* download;

  if (Either.isLeft(downloaded)) return downloaded.left;

  const { contentType, bytes } = downloaded.right;
  const key = `customEmoji/${id}/${createId()}.${contentType.split("/")[1]}`;

  yield* s3.uploadFile({ key, file: bytes, bucket: "apollo", contentType });

  const created = yield* db.customEmoji
    .create({
      data: {
        id,
        organizationId: imported.organizationId,
        teamId: null,
        addedByMemberId: imported.createdByMemberId,
        name: entry.name,
        activeName: entry.name,
        image: key,
      },
      select: { id: true },
    })
    .pipe(
      Effect.as(true),
      Effect.catchTag("PrismaUniqueConstraintError", () => Effect.succeed(false)),
    );

  if (!created) {
    yield* Effect.logWarning("Orphaned custom emoji object after a name race", { key });

    const raced = yield* db.customEmoji.findUnique({ where: { id }, select: { id: true } });

    return raced === null ? ("exists" as const) : ("imported" as const);
  }

  yield* transforms.scheduleTransform({ _tag: "emoji", id }, key);

  return "imported" as const;
});

interface ImportEmojiEntriesOptions<E, R> extends ResolvedEmojiManifest {
  readonly imported: ChatImportRow;
  readonly download: (entry: EmojiEntry) => EmojiDownload<E, R>;
}

export const importEmojiEntries = Effect.fn("chatImport.importEmojiEntries")(function* <E, R>({
  imported,
  emoji,
  skipped,
  download,
}: ImportEmojiEntriesOptions<E, R>) {
  const db = yield* PrismaService;

  const importId = imported.id;
  const entries = Array.dedupeWith(emoji, (left, right) => left.name === right.name);
  const outcomes = yield* Effect.forEach(
    entries,
    (entry) => importEmojiRow({ imported, entry, download: download(entry) }),
    { concurrency: CHAT_IMPORT_EMOJI_CONCURRENCY },
  );
  const [skipReasons, created] = Array.partition(outcomes, (outcome) => outcome === "imported");
  const duplicateNames = emoji.length - entries.length;
  const reasons = [...skipped, ...skipReasons];
  const totals = {
    customEmojiImported: created.length,
    customEmojiSkipped: reasons.length + duplicateNames,
  };

  yield* db.chatImport.update({ where: { id: importId }, data: totals });
  yield* Effect.annotateCurrentSpan({
    "slack_import.emoji.imported": totals.customEmojiImported,
    "slack_import.emoji.skipped": totals.customEmojiSkipped,
  });
  yield* Effect.logInfo("Imported custom emoji", {
    importId,
    provider: imported.provider,
    ...totals,
    duplicateNames,
    skipReasons: Record.map(
      Array.groupBy(reasons, (reason) => reason),
      Array.length,
    ),
  });

  const session = yield* importAnalyticsSession(imported);

  yield* Option.match(session, {
    onNone: () => Effect.void,
    onSome: (analytics) =>
      analytics.capture("import_emoji_imported", {
        import_id: importId,
        provider: imported.provider,
        imported: totals.customEmojiImported,
        skipped: totals.customEmojiSkipped,
        $insert_id: `chat-import-emoji-imported-${importId}`,
      }),
  });
});
