import type { ChatFollowUps, ChatUnreactInput } from "@/components/chat/model/surface";
import type { ChatMessageRow } from "@/components/chat/model/types";
import type { NativeMenuItem } from "@/components/native/types";
import { m } from "@reintersect/copy/messages";
import { agentReactionItems } from "./agentReactionItems";

export type FollowUpMenuSource = Pick<
  ChatFollowUps,
  "allows" | "forMessage" | "kindFor" | "cancel"
>;

export interface FollowUpMenuItemsInput {
  readonly row: ChatMessageRow;
  readonly followUps: FollowUpMenuSource;
  readonly onRemind: (title: string) => void;
}

export const followUpMenuItems = ({
  row,
  followUps,
  onRemind,
}: FollowUpMenuItemsInput): ReadonlyArray<NativeMenuItem> => {
  if (!followUps.allows(row)) return [];

  const pending = followUps.forMessage(row.messageId);

  if (pending !== undefined) {
    return [
      {
        label: m.dm_extras_follow_up_cancel(),
        icon: "alarm-clock-off",
        onPress: () => followUps.cancel(pending),
      },
    ];
  }

  const label =
    followUps.kindFor(row) === "noReplyBy"
      ? m.dm_extras_follow_up_no_reply()
      : m.dm_extras_follow_up_remind();

  return [{ label, icon: "alarm-clock", onPress: () => onRemind(label) }];
};

const group = (items: ReadonlyArray<NativeMenuItem>): ReadonlyArray<NativeMenuItem> =>
  items.length === 0 ? [] : [{ inline: true, label: "", submenu: items }];

export interface ChatExtraMenuInput {
  readonly row: ChatMessageRow;
  readonly writable: boolean;
  readonly corrections: (row: ChatMessageRow) => ReadonlyArray<NativeMenuItem>;
  readonly followUps: FollowUpMenuSource;
  readonly onRemind: (row: ChatMessageRow, title: string) => void;
  readonly removeAgent: ((input: ChatUnreactInput) => void) | undefined;
  readonly emojiName: (emoji: string) => string;
}

export const chatExtraMenuItems = ({
  row,
  writable,
  corrections,
  followUps,
  onRemind,
  removeAgent,
  emojiName,
}: ChatExtraMenuInput) => {
  const agentItems =
    removeAgent === undefined || !writable
      ? []
      : agentReactionItems({
          row,
          emojiName,
          onRemove: (emoji) => removeAgent({ message: row, emoji }),
        });

  return [
    ...group(writable ? corrections(row) : []),
    ...group([
      ...followUpMenuItems({ row, followUps, onRemind: (title) => onRemind(row, title) }),
      ...agentItems,
    ]),
  ];
};
