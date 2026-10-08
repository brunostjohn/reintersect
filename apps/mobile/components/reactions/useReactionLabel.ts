import { m } from "@reintersect/copy/messages";
import { useQuery } from "@reintersect/database/zero/react";
import { ReactionKeyFromString } from "@reintersect/effect/schema/reactionKey";
import { queries } from "@reintersect/zero";
import { Option, Schema } from "effect";

const decodeReactionKey = Schema.decodeUnknownOption(ReactionKeyFromString);

export const useReactionLabel = (reactionKey: string) => {
  const customEmojiId = Option.flatMap(decodeReactionKey(reactionKey), (key) =>
    key._tag === "custom" ? Option.some(key.customEmojiId) : Option.none(),
  );
  const [customEmoji] = useQuery(
    Option.isSome(customEmojiId) ? queries.customEmoji.workspace({}) : undefined,
  );

  return Option.match(customEmojiId, {
    onNone: () => reactionKey,
    onSome: (id) => {
      const record = customEmoji?.find((emoji) => emoji.id === id);
      return record ? `:${record.name}:` : m.composer_reaction_unavailable_custom_emoji();
    },
  });
};
