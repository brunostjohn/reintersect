import type { AppLogPlacement } from "./appLogPlacement";
import type { AppLogEvent } from "./types";
import { View } from "react-native";
import { reactedWith } from "@/components/chat/actions/quickReactions";
import { FocusDepthRow } from "@/components/circleChat/machine/FocusDepthRow";
import { useEmojiPicker } from "@/components/emoji/EmojiPickerProvider";
import { RowUpgradeScope } from "@/components/lists/rowUpgrades";
import { NativeContextMenu } from "@/components/native/NativeContextMenu";
import { useReactionActors } from "@/components/reactions/ReactionActorsHost";
import { ReactionActorsSheet } from "@/components/reactions/ReactionActorsSheet";
import { haptics } from "@/lib/haptics";
import { useMyMemberId } from "@/lib/member";
import { AppLogDaySeparator, AppLogNewAbove } from "./AppLogDividers";
import { AppLogLine } from "./AppLogLine";
import { useAppLogContext } from "./appLogContext";
import { appLogMenuItems } from "./appLogMenuItems";

const PREVIEW_RADIUS = 8;

export interface AppLogRowProps {
  event: AppLogEvent;
  placement: AppLogPlacement;
}

export const AppLogRow = ({ event, placement }: AppLogRowProps) => {
  const { now, writable, actions, subscriptions, focus, expanded, toggleExpanded } =
    useAppLogContext();
  const memberId = useMyMemberId();
  const { pickEmoji } = useEmojiPicker();
  const { key, thread, appStreamId } = event;
  const reactionActors = useReactionActors({ groups: event.reactions, ownerKey: `log:${key}` });
  const isExpanded = expanded.has(key);
  const focused = focus.focusedConversationIds.includes(thread.id);
  const stream = subscriptions.streamFor(appStreamId);

  const addReaction = () =>
    pickEmoji(
      (emoji) => {
        if (reactedWith({ reactions: event.reactions, emoji, memberId })) return;

        actions.react(event, emoji, "reaction_picker");
      },
      { customEmoji: "reaction" },
    );

  const toggleReaction = (emoji: string, reacted: boolean) => {
    haptics.select();
    if (reacted) {
      actions.unreact(event, emoji);
      return;
    }

    actions.react(event, emoji, "reaction_chip");
  };

  const toggleFocus = () => focus.toggle(thread.id, "tag");

  const menuItems = appLogMenuItems({
    event,
    writable,
    expanded: isExpanded,
    focused,
    stream:
      stream !== undefined && subscriptions.canSubscribe(appStreamId)
        ? { name: stream.name, subscribed: subscriptions.isSubscribed(appStreamId) }
        : null,
    onAddReaction: addReaction,
    onShowReactions: () => reactionActors.show(),
    onOpen: () => actions.open(thread.id),
    onShowInChat: actions.showInChat,
    onCopyLink: () => actions.copyLink(thread.id),
    onMove: () => actions.move(thread.id),
    onToggleExpanded: () => toggleExpanded(key),
    onToggleFocus: toggleFocus,
    onToggleSubscribed: () => subscriptions.toggle(appStreamId),
  });

  return (
    <RowUpgradeScope>
      <View testID="appLogEntry">
        {placement.newAbove ? <AppLogNewAbove /> : null}
        {placement.day ? <AppLogDaySeparator at={event.createdAt} now={now} /> : null}
        <FocusDepthRow focus={focus} rowKey={key} conversationId={thread.id}>
          <View className="px-2">
            <NativeContextMenu items={menuItems} previewRadius={PREVIEW_RADIUS}>
              <AppLogLine
                event={event}
                placement={placement}
                expanded={isExpanded}
                focused={focused}
                menuItems={menuItems}
                onPress={() => (thread.moved ? actions.open(thread.id) : toggleExpanded(key))}
                onOpen={() => actions.open(thread.id)}
                onToggleFocus={toggleFocus}
                onToggleReaction={toggleReaction}
                onAddReaction={addReaction}
              />
            </NativeContextMenu>
          </View>
        </FocusDepthRow>
        {reactionActors.localSheet === null ? null : (
          <ReactionActorsSheet groups={event.reactions} {...reactionActors.localSheet} />
        )}
      </View>
    </RowUpgradeScope>
  );
};
