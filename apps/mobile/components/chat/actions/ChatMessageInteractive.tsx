import type { ComponentProps, ReactNode } from "react";
import type { AccessibilityActionEvent, GestureResponderEvent } from "react-native";
import type { ChatSurface } from "@/components/chat/model/surface";
import type { ChatMessageRow } from "@/components/chat/model/types";
import type { ChatMessageActions, ChatMessageHandlers } from "./useChatMessageMenu";
import { hslToRgb } from "@reintersect/ui-react-native";
import { useEffect, useId, useRef, useState } from "react";
import { View } from "react-native";
import { GestureDetector } from "react-native-gesture-handler";
import Animated from "react-native-reanimated";
import * as ContextMenu from "zeego/context-menu";
import { useRowUpgraded } from "@/components/lists/rowUpgrades";
import { renderMenuItems } from "@/components/menus/menuItems";
import {
  markMenuClosed,
  markMenuOpen,
  menuTouchCancelled,
  menuTouchEnded,
  menuTouchStarted,
} from "@/components/menus/menuPressGuard";
import { MenuTouchClaimContext, useMenuTriggerClaims } from "@/components/menus/menuTouchClaim";
import { useReactionActors } from "@/components/reactions/ReactionActorsHost";
import { ReactionActorsSheet } from "@/components/reactions/ReactionActorsSheet";
import { useTheme } from "@/hooks/useTheme";
import { haptics } from "@/lib/haptics";
import { useSharedChatMessageActions } from "./ChatMessageActions";
import {
  QUICK_REACTION_STRIP_HEIGHT,
  QuickReactionStrip,
  quickReactionStripWidth,
} from "./QuickReactionStrip";
import { ReplySwipeReveal } from "./ReplySwipeReveal";
import { IDLE_MENU, useChatMessageActions } from "./useChatMessageMenu";
import { useReplySwipe } from "./useReplySwipe";

const PREVIEW_RADIUS = 16;
const STRIP_SCREEN_MARGIN = 16;

type RootProps = ComponentProps<typeof ContextMenu.Root>;

export interface ChatMessageInteractiveProps extends ChatMessageHandlers {
  readonly row: ChatMessageRow;
  readonly surface: ChatSurface;
  readonly children: ReactNode;
}

interface InteractiveMessageProps extends ChatMessageInteractiveProps {
  readonly actions: ChatMessageActions;
}

const InteractiveMessage = ({
  row,
  actions,
  onReply,
  onEdit,
  onOpenConversation,
  onShowInChat,
  children,
}: InteractiveMessageProps) => {
  const theme = useTheme();
  const owner = useId();
  const [liftedId, setLiftedId] = useState<string | null>(null);
  const [touch, setTouch] = useState(0);
  const { claimed, claims } = useMenuTriggerClaims(row.messageId);
  const { upgraded, upgradeNow } = useRowUpgraded();
  const reactionActors = useReactionActors({
    groups: row.reactions,
    ownerKey: `menu:${row.messageId}`,
  });
  const afterHide = useRef<(() => void) | null>(null);
  const handlers = {
    onReply,
    onEdit,
    onOpenConversation,
    onShowInChat,
    onShowReactions: () => reactionActors.show(),
  };
  const swipe = useReplySwipe({
    enabled: actions.swipeEnabled,
    resetKey: row.messageId,
    onReply: () => onReply(row),
  });
  const { items, strip, accessibility } = upgraded
    ? actions.menuFor({ row, handlers, touch })
    : IDLE_MENU;
  const { selecting } = actions;
  const lifted = liftedId === row.messageId;

  useEffect(() => () => markMenuClosed(owner), [owner]);

  const rootProps = {
    onOpenWillChange: (open: boolean) => {
      if (open) markMenuOpen(owner);
      setLiftedId(open ? row.messageId : null);
    },
    onOpenChange: (open: boolean) => {
      if (open) {
        haptics.press();

        return;
      }

      markMenuClosed(owner);

      const pending = afterHide.current;
      afterHide.current = null;
      pending?.();
    },
    __unsafeIosProps: {
      isContextMenuEnabled: !(selecting || claimed),
      previewConfig: {
        previewType: "DEFAULT",
        backgroundColor: hslToRgb(theme.elevated),
        borderRadius: PREVIEW_RADIUS,
      },
    },
  } as RootProps;

  const armMenu = ({ nativeEvent }: GestureResponderEvent) => {
    upgradeNow();
    setTouch((current) => current + 1);
    if (!selecting) menuTouchStarted(nativeEvent.timestamp);
  };

  const runAccessibilityAction = ({ nativeEvent }: AccessibilityActionEvent) =>
    accessibility.find(({ name }) => name === nativeEvent.actionName)?.run();

  return (
    <View>
      {upgraded && actions.swipeEnabled ? (
        <ReplySwipeReveal translation={swipe.translation} />
      ) : null}
      <GestureDetector gesture={swipe.gesture}>
        <Animated.View style={upgraded ? swipe.rowStyle : undefined}>
          <ContextMenu.Root {...rootProps}>
            <ContextMenu.Trigger>
              <View
                collapsable={false}
                accessible
                accessibilityActions={accessibility.map(({ name, label }) => ({ name, label }))}
                onAccessibilityAction={runAccessibilityAction}
                onTouchStart={armMenu}
                onTouchEnd={({ nativeEvent }) => menuTouchEnded(nativeEvent.timestamp)}
                onTouchCancel={menuTouchCancelled}
                style={
                  lifted
                    ? {
                        backgroundColor: theme.elevated,
                        borderCurve: "continuous",
                        borderRadius: PREVIEW_RADIUS,
                      }
                    : undefined
                }
              >
                <MenuTouchClaimContext.Provider value={claims}>
                  {children}
                </MenuTouchClaimContext.Provider>
              </View>
            </ContextMenu.Trigger>
            <ContextMenu.Content>
              {renderMenuItems({ Menu: ContextMenu, items })}
              {strip === null ? null : (
                <ContextMenu.Auxiliary
                  anchorPosition="automatic"
                  alignmentHorizontal="previewLeading"
                  height={QUICK_REACTION_STRIP_HEIGHT}
                  width={quickReactionStripWidth(strip.length)}
                  marginWithScreenEdge={STRIP_SCREEN_MARGIN}
                  transitionEntranceDelay="RECOMMENDED"
                >
                  {({ dismissMenu }) => (
                    <QuickReactionStrip
                      reactions={strip}
                      onToggle={(reaction) => {
                        actions.toggleReaction(row, reaction);
                        dismissMenu();
                      }}
                      onAdd={() => {
                        afterHide.current = () => actions.addReaction(row);
                        dismissMenu();
                      }}
                    />
                  )}
                </ContextMenu.Auxiliary>
              )}
            </ContextMenu.Content>
          </ContextMenu.Root>
        </Animated.View>
      </GestureDetector>
      {reactionActors.localSheet === null ? null : (
        <ReactionActorsSheet groups={row.reactions} {...reactionActors.localSheet} />
      )}
    </View>
  );
};

const LocalActionsMessage = (props: ChatMessageInteractiveProps) => {
  const actions = useChatMessageActions(props.surface);

  return <InteractiveMessage {...props} actions={actions} />;
};

export const ChatMessageInteractive = (props: ChatMessageInteractiveProps) => {
  const shared = useSharedChatMessageActions(props.surface);

  return shared === null ? (
    <LocalActionsMessage {...props} />
  ) : (
    <InteractiveMessage {...props} actions={shared} />
  );
};
