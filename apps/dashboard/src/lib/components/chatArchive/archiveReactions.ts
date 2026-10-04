import type { CustomEmojiAdapter } from "@reintersect/tiptap-svelte";
import { customReactionKey } from "@reintersect/effect/schema";
import { normalizeSlackEmojiName } from "@reintersect/slack-export/emoji";
import { Option, pipe, Schema } from "effect";

const ArchiveReactionsSchema = Schema.Array(
  Schema.Struct({
    name: Schema.String,
    unicode: Schema.NullOr(Schema.String),
    count: Schema.Number,
    sourceUserIds: Schema.Array(Schema.String),
  }),
);

export type ArchiveReaction = (typeof ArchiveReactionsSchema.Type)[number];

export type ArchiveCustomEmoji = Pick<CustomEmojiAdapter, "byName">;

const decodeArchiveReactions = Schema.decodeUnknownOption(ArchiveReactionsSchema);

export const archiveReactions = (value: unknown) =>
  Option.match(decodeArchiveReactions(value), {
    onNone: () => [],
    onSome: (reactions) => reactions.filter((reaction) => reaction.count > 0),
  });

export const archiveReactionKey = (
  reaction: ArchiveReaction,
  customEmoji: ArchiveCustomEmoji | undefined,
) =>
  pipe(
    Option.fromNullable(reaction.unicode),
    Option.orElse(() =>
      pipe(
        normalizeSlackEmojiName(reaction.name),
        Option.flatMapNullable((name) => customEmoji?.byName(name)),
        Option.map((record) => customReactionKey(record.id)),
      ),
    ),
    Option.getOrElse(() => `:${reaction.name}:`),
  );
