import type { SlackToken } from "@reintersect/effect/services";
import type { SlackImportRow } from "#slackImport/types";
import { PrismaService } from "@reintersect/database";
import { Slack } from "@reintersect/effect/services";
import { resolveSlackEmojiManifest } from "@reintersect/slack-export";
import { Array, Effect, Option, Record } from "effect";
import { SLACK_EMOJI_IMPORT_CONCURRENCY } from "#slackImport/constants";
import { importEmojiRow } from "#slackImport/emojiRow";
import { importAnalyticsSession } from "#slackImport/runState";

interface ImportCustomEmojiOptions {
  readonly imported: SlackImportRow;
  readonly token: SlackToken;
}

interface StoreEmojiManifestOptions {
  readonly importId: string;
  readonly token: SlackToken;
}

export const storeEmojiManifest = Effect.fn("slackImport.storeEmojiManifest")(function* ({
  importId,
  token,
}: StoreEmojiManifestOptions) {
  const db = yield* PrismaService;
  const slack = yield* Slack;

  const emojiManifest = yield* slack.listEmoji(token);
  const manifest = resolveSlackEmojiManifest(emojiManifest);

  yield* db.slackImportPrivate.upsert({
    where: { importId },
    create: { importId, emojiManifest },
    update: { emojiManifest },
  });
  yield* db.slackImport.update({
    where: { id: importId },
    data: { customEmojiCount: manifest.emoji.length },
  });

  return manifest;
});

export const importCustomEmoji = Effect.fn("slackImport.importCustomEmoji")(function* ({
  imported,
  token,
}: ImportCustomEmojiOptions) {
  const db = yield* PrismaService;

  const importId = imported.id;
  const manifest = yield* storeEmojiManifest({ importId, token });
  const entries = Array.dedupeWith(manifest.emoji, (left, right) => left.name === right.name);

  const outcomes = yield* Effect.forEach(entries, (entry) => importEmojiRow({ imported, entry }), {
    concurrency: SLACK_EMOJI_IMPORT_CONCURRENCY,
  });
  const [skipReasons, created] = Array.partition(outcomes, (outcome) => outcome === "imported");
  const duplicateNames = manifest.emoji.length - entries.length;
  const reasons = [...Array.map(manifest.skipped, ({ reason }) => reason), ...skipReasons];
  const totals = {
    customEmojiImported: created.length,
    customEmojiSkipped: reasons.length + duplicateNames,
  };

  yield* db.slackImport.update({ where: { id: importId }, data: totals });
  yield* Effect.annotateCurrentSpan({
    "slack_import.emoji.imported": totals.customEmojiImported,
    "slack_import.emoji.skipped": totals.customEmojiSkipped,
  });
  yield* Effect.logInfo("Imported Slack custom emoji", {
    importId,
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
      analytics.capture("slack_import_emoji_imported", {
        import_id: importId,
        imported: totals.customEmojiImported,
        skipped: totals.customEmojiSkipped,
        $insert_id: `slack-import-emoji-imported-${importId}`,
      }),
  });
});
