import type { QueryResultType } from "@reintersect/database/zero";
import type { queries } from "@reintersect/zero";
import { Array, Option, pipe, Schema } from "effect";
import { EMOJI_RUNG, entityImageUri } from "@/lib/apolloCdn";

type CustomEmojiRow = QueryResultType<typeof queries.customEmoji.workspace>[number];

const CUSTOM_EMOJI_NAME_MAX_LENGTH = 32;

const CUSTOM_EMOJI_NAME_MIN_LENGTH = 2;

const ArchiveReactionsSchema = Schema.Array(
  Schema.Struct({
    name: Schema.String,
    unicode: Schema.NullOr(Schema.String),
    count: Schema.Number,
    slackUserIds: Schema.Array(Schema.String),
  }),
);

export type ArchiveReaction = (typeof ArchiveReactionsSchema.Type)[number];

export type ArchiveReactionGlyph =
  | { readonly kind: "text"; readonly text: string }
  | { readonly kind: "image"; readonly uri: string; readonly name: string };

const decodeArchiveReactions = Schema.decodeUnknownOption(ArchiveReactionsSchema);

export const archiveReactions = (value: unknown) =>
  Option.match(decodeArchiveReactions(value), {
    onNone: () => [],
    onSome: (reactions) => Array.filter(reactions, (reaction) => reaction.count > 0),
  });

const normalizeSlackEmojiName = (name: string) =>
  Option.liftPredicate(
    name
      .toLowerCase()
      .replace(/[^a-z0-9_-]/g, "-")
      .replace(/-+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, CUSTOM_EMOJI_NAME_MAX_LENGTH),
    (normalized) => normalized.length >= CUSTOM_EMOJI_NAME_MIN_LENGTH,
  );

export const customEmojiImagesByName = (rows: ReadonlyArray<CustomEmojiRow>) =>
  new Map(
    rows
      .filter((row) => row.deletedAt === null)
      .flatMap((row) => {
        const uri = entityImageUri({
          image: row.image,
          imageTransformedAt: row.imageTransformedAt,
          context: "emoji",
          width: EMOJI_RUNG,
        });
        if (uri === undefined) return [];

        return [row.name, ...row.aliases.map((alias) => alias.name)].map(
          (name) => [name, uri] as const,
        );
      }),
  );

export const archiveReactionGlyph = (
  reaction: ArchiveReaction,
  customImages: ReadonlyMap<string, string>,
): ArchiveReactionGlyph =>
  pipe(
    Option.fromNullable(reaction.unicode),
    Option.map((text): ArchiveReactionGlyph => ({ kind: "text", text })),
    Option.orElse(() =>
      pipe(
        normalizeSlackEmojiName(reaction.name),
        Option.flatMapNullable((name) => customImages.get(name)),
        Option.map((uri): ArchiveReactionGlyph => ({ kind: "image", uri, name: reaction.name })),
      ),
    ),
    Option.getOrElse((): ArchiveReactionGlyph => ({ kind: "text", text: `:${reaction.name}:` })),
  );
