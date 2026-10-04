import type { EmojiEntry } from "#chatImport/images/types";
import { normalizeSlackEmojiName } from "@reintersect/slack-export";
import { Array, Either, Option, Order, Record } from "effect";

const BY_SOURCE_NAME = Order.mapInput(
  Order.string,
  ([sourceName]: readonly [string, string]) => sourceName,
);

export const discordManifestEmoji = (manifest: Record.ReadonlyRecord<string, string>) => {
  const [skipped, emoji] = Array.partitionMap(
    Array.sort(Record.toEntries(manifest), BY_SOURCE_NAME),
    ([sourceName, url]): Either.Either<EmojiEntry, "invalidName"> =>
      Option.match(normalizeSlackEmojiName(sourceName), {
        onNone: () => Either.left("invalidName"),
        onSome: (name) => Either.right({ sourceName, name, url }),
      }),
  );

  return { emoji, skipped };
};
