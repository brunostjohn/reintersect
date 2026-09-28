import type { ResolvedSlackEmoji, SkippedSlackEmoji, SlackEmojiSkipReason } from "#types";
import { isStandardEmojiShortcode } from "@reintersect/tiptap/isomorphic/emoji";
import { Array, Either, Option, Order, pipe, Record } from "effect";

const CUSTOM_EMOJI_NAME_MAX_LENGTH = 32;

const CUSTOM_EMOJI_NAME_MIN_LENGTH = 2;

const ALIAS_PREFIX = "alias:";

const SKIN_TONE_SUFFIX = /^(.+?)::skin-tone-([2-6])$/;

export const parseShortcode = (value: string) =>
  Option.match(Option.fromNullable(SKIN_TONE_SUFFIX.exec(value)), {
    onNone: () => ({ name: value, skinTone: Option.none<number>() }),
    onSome: ([, name = value, tone]) => ({ name, skinTone: Option.some(Number(tone)) }),
  });

export const normalizeSlackEmojiName = (name: string) =>
  Option.liftPredicate(
    name
      .toLowerCase()
      .replace(/[^a-z0-9_-]/g, "-")
      .replace(/-+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, CUSTOM_EMOJI_NAME_MAX_LENGTH),
    (normalized) => normalized.length >= CUSTOM_EMOJI_NAME_MIN_LENGTH,
  );

interface ResolveImageOptions {
  readonly manifest: Record.ReadonlyRecord<string, string>;
  readonly slackName: string;
  readonly visited: ReadonlyArray<string>;
}

const resolveImageUrl = ({
  manifest,
  slackName,
  visited,
}: ResolveImageOptions): Either.Either<string, SlackEmojiSkipReason> =>
  Option.match(Record.get(manifest, slackName), {
    onNone: () =>
      Either.left<SlackEmojiSkipReason>(
        isStandardEmojiShortcode(parseShortcode(slackName).name)
          ? "aliasOfStandard"
          : "aliasUnresolved",
      ),
    onSome: (value) => {
      if (!value.startsWith(ALIAS_PREFIX)) return Either.right(value);

      const target = value.slice(ALIAS_PREFIX.length);

      if (visited.includes(target)) return Either.left<SlackEmojiSkipReason>("aliasUnresolved");

      return resolveImageUrl({ manifest, slackName: target, visited: [...visited, target] });
    },
  });

export const resolveSlackEmojiManifest = (manifest: Record.ReadonlyRecord<string, string>) => {
  const slackNames = Array.sort(Object.keys(manifest), Order.string);

  const [skipped, emoji] = Array.partitionMap(slackNames, (slackName) =>
    Option.match(normalizeSlackEmojiName(slackName), {
      onNone: () => Either.left<SkippedSlackEmoji>({ slackName, reason: "invalidName" }),
      onSome: (name) =>
        pipe(
          resolveImageUrl({ manifest, slackName, visited: [slackName] }),
          Either.map((url): ResolvedSlackEmoji => ({ slackName, name, url })),
          Either.mapLeft((reason): SkippedSlackEmoji => ({ slackName, reason })),
        ),
    }),
  );

  return { emoji, skipped };
};
