import type { ChatMessageRow } from "@/components/chat/model/types";
import type { NativeMenuItem } from "@/components/native/types";
import { m } from "@reintersect/copy/messages";
import { ReactionKeyFromString } from "@reintersect/effect/schema/reactionKey";
import { Array, Option, Schema } from "effect";
import { isCircleAgentReactionActor } from "@/components/chat/model/directReactions";

const decodeReactionKey = Schema.decodeUnknownOption(ReactionKeyFromString);

export interface CustomEmojiName {
  readonly id: string;
  readonly name: string;
}

export const reactionEmojiName = (emoji: string, customEmoji: ReadonlyArray<CustomEmojiName>) =>
  Option.match(decodeReactionKey(emoji), {
    onNone: () => emoji,
    onSome: (key) => {
      if (key._tag !== "custom") return emoji;

      const record = customEmoji.find(({ id }) => id === key.customEmojiId);

      return record ? `:${record.name}:` : m.composer_reaction_unavailable_custom_emoji();
    },
  });

export interface AgentReactionItemsInput {
  readonly row: ChatMessageRow;
  readonly emojiName: (emoji: string) => string;
  readonly onRemove: (emoji: string) => void;
}

export const agentReactionItems = ({ row, emojiName, onRemove }: AgentReactionItemsInput) =>
  Array.filterMap(row.reactions, ({ emoji, actors }) =>
    actors.some(isCircleAgentReactionActor)
      ? Option.some<NativeMenuItem>({
          label: m.dm_extras_agent_reaction_remove({ emoji: emojiName(emoji) }),
          icon: "circle-minus",
          onPress: () => onRemove(emoji),
        })
      : Option.none(),
  );
