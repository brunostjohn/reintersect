import type { JSONContent } from "@tiptap/core";
import { PrismaService } from "@reintersect/database";
import { normalizeSlackEmojiName, resolveSlackEmojiManifest } from "@reintersect/slack-export";
import { Array, Effect, HashMap, Option, Predicate, pipe } from "effect";
import { importedEmojiId } from "#slackImport/emojiRow";
import { importAnalyticsSession } from "#slackImport/runState";

const SCOPABLE_STATUSES = ["active", "completed"] as const;

const SCOPE_MIN_USES = 3;

const SCOPE_PAGE_SIZE = 1000;

type EmojiUsage = HashMap.HashMap<string, HashMap.HashMap<string, number>>;

interface EmojiUse {
  readonly emojiId: string;
  readonly uses: number;
}

const inlineEmojiIds = (node: JSONContent): ReadonlyArray<string> => [
  ...pipe(
    Option.liftPredicate(node.attrs?.id, Predicate.isString),
    Option.filter(() => node.type === "customEmoji"),
    Option.toArray,
  ),
  ...Array.flatMap(node.content ?? [], inlineEmojiIds),
];

const addUse = (usage: EmojiUsage, teamId: string, { emojiId, uses }: EmojiUse): EmojiUsage =>
  HashMap.modifyAt(usage, emojiId, (teams) =>
    Option.some(
      HashMap.modifyAt(Option.getOrElse(teams, HashMap.empty<string, number>), teamId, (count) =>
        Option.some(Option.getOrElse(count, () => 0) + uses),
      ),
    ),
  );

const loadImportedEmojiIds = Effect.fn("slackImport.loadImportedEmojiIds")(function* (
  importId: string,
) {
  const db = yield* PrismaService;

  const secrets = yield* db.slackImportPrivate.findUnique({
    where: { importId },
    select: { emojiManifest: true },
  });
  const entries = pipe(
    Option.fromNullable(secrets?.emojiManifest),
    Option.map((manifest) => resolveSlackEmojiManifest(manifest).emoji),
    Option.getOrElse(() => []),
    Array.dedupeWith((left, right) => left.name === right.name),
  );

  return HashMap.fromIterable(
    Array.map(entries, ({ name, slackName }) => [name, importedEmojiId(importId, slackName)]),
  );
});

interface CollectUsageOptions {
  readonly importId: string;
  readonly byName: HashMap.HashMap<string, string>;
}

const collectUsage = Effect.fn("slackImport.collectEmojiUsage")(function* ({
  importId,
  byName,
}: CollectUsageOptions) {
  const db = yield* PrismaService;

  const importedIds = new Set(HashMap.values(byName));
  const page = (afterId: Option.Option<string>) =>
    db.slackArchiveMessage.findMany({
      where: {
        importId,
        ...Option.match(afterId, { onNone: () => ({}), onSome: (id) => ({ id: { gt: id } }) }),
      },
      orderBy: { id: "asc" },
      take: SCOPE_PAGE_SIZE,
      select: { id: true, teamId: true, content: true, reactions: true },
    });

  return yield* Effect.iterate(
    {
      usage: HashMap.empty<string, HashMap.HashMap<string, number>>(),
      cursor: Option.none<string>(),
      done: false,
    },
    {
      while: ({ done }) => !done,
      body: ({ usage, cursor }) =>
        Effect.map(page(cursor), (rows) => ({
          usage: Array.reduce(rows, usage, (acc, { teamId, content, reactions }) => {
            const reacted = Array.filterMap(reactions, ({ name, unicode, count }) =>
              pipe(
                Option.liftPredicate(name, () => unicode === null),
                Option.flatMap(normalizeSlackEmojiName),
                Option.flatMap((normalized) => HashMap.get(byName, normalized)),
                Option.map((emojiId): EmojiUse => ({ emojiId, uses: Math.max(count, 1) })),
              ),
            );
            const inline = pipe(
              Option.fromNullable(content),
              Option.map(inlineEmojiIds),
              Option.getOrElse((): ReadonlyArray<string> => []),
              Array.filter((emojiId) => importedIds.has(emojiId)),
              Array.map((emojiId): EmojiUse => ({ emojiId, uses: 1 })),
            );

            return Array.reduce([...reacted, ...inline], acc, (next, use) =>
              addUse(next, teamId, use),
            );
          }),
          cursor: Option.map(Array.last(rows), ({ id }) => id),
          done: rows.length < SCOPE_PAGE_SIZE,
        })),
    },
  ).pipe(Effect.map(({ usage }) => usage));
});

const singleCircle = (teams: HashMap.HashMap<string, number>) =>
  pipe(
    Option.liftPredicate(HashMap.toEntries(teams), (entries) => entries.length === 1),
    Option.flatMap(Array.head),
    Option.filter(([, uses]) => uses >= SCOPE_MIN_USES),
    Option.map(([teamId]) => teamId),
  );

export const scopeImportedEmoji = Effect.fn("slackImport.scopeImportedEmoji")(function* (
  importId: string,
) {
  const db = yield* PrismaService;

  yield* Effect.annotateCurrentSpan({ "slack_import.id": importId });
  const imported = yield* db.slackImport.findFirst({
    where: { id: importId, status: { in: [...SCOPABLE_STATUSES] } },
  });

  if (imported === null) return;

  const byName = yield* loadImportedEmojiIds(importId);

  if (HashMap.isEmpty(byName)) return;

  const usage = yield* collectUsage({ importId, byName });
  const scoped = yield* Effect.forEach(
    Array.filterMap(HashMap.toEntries(usage), ([emojiId, teams]) =>
      Option.map(singleCircle(teams), (teamId) => ({ emojiId, teamId })),
    ),
    ({ emojiId, teamId }) =>
      db.customEmoji.updateMany({
        where: {
          id: emojiId,
          organizationId: imported.organizationId,
          teamId: null,
          deletedAt: null,
        },
        data: { teamId },
      }),
  );
  const totals = {
    considered: HashMap.size(usage),
    scoped: Array.reduce(scoped, 0, (sum, { count }) => sum + count),
  };

  yield* Effect.annotateCurrentSpan({
    "slack_import.emoji.considered": totals.considered,
    "slack_import.emoji.scoped": totals.scoped,
  });

  if (totals.considered === 0) return;

  const session = yield* importAnalyticsSession(imported);

  yield* Option.match(session, {
    onNone: () => Effect.void,
    onSome: (analytics) =>
      analytics.capture("slack_import_emoji_scoped", {
        import_id: importId,
        ...totals,
        $insert_id: `slack-import-emoji-scoped-${importId}`,
      }),
  });
});
