import type { ReactNode } from "react";
import type { ChatComposerDraftTarget } from "@/components/chat/composer/ChatComposer";
import type { ChatReplyTarget, ChatSurface } from "@/components/chat/model/surface";
import type { ChatMessageRow } from "@/components/chat/model/types";
import type { DmPerson } from "./types";
import type { DmJumpChannel } from "./useDmJump";
import { m } from "@reintersect/copy/messages";
import { useQuery } from "@reintersect/database/zero/react";
import { queries } from "@reintersect/zero";
import { memo, useEffect, useMemo, useState } from "react";
import { StyleSheet, useWindowDimensions, View } from "react-native";
import Animated, {
  interpolate,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { ChatComposer, useChatComposerRestHeight } from "@/components/chat/composer/ChatComposer";
import { useComposerHeight } from "@/components/chat/composer/useComposerHeight";
import { useSentHold } from "@/components/chat/composer/useSentHold";
import { replyTargetOf } from "@/components/circleChat/circleStreamRows";
import { DmAgreedCard } from "@/components/dms/agreed/DmAgreedCard";
import { MoveSelectionBar } from "@/components/dms/move/MoveSelectionBar";
import { MoveToCircleSheet } from "@/components/dms/move/MoveToCircleSheet";
import { DmMoveMenuContext, moveMenuItems } from "@/components/dms/move/moveMenu";
import { useDmMoveFlow } from "@/components/dms/move/useDmMoveFlow";
import { ChatKeyboardScreen } from "@/components/KeyboardScreen";
import { PRESENCE_EASE, PRESENCE_SLOW_MS } from "@/components/native/presenceMotion";
import { useCircleChatEnabled } from "@/hooks/useCircleChatFlag";
import { useSettledHeaderHeight } from "@/hooks/useSettledHeaderHeight";
import { useMyMemberId } from "@/lib/member";
import { DmChatList } from "./DmChatList";
import { createDmChatSurface } from "./dmSurface";

const DOCK_PARKED = 0.999;

interface ComposerDockProps {
  readonly hidden: boolean;
  readonly travel: number;
  readonly children: ReactNode;
}

const ComposerDock = ({ hidden, travel, children }: ComposerDockProps) => {
  const { height } = useWindowDimensions();
  const reduceMotion = useReducedMotion();
  const away = useSharedValue(hidden ? 1 : 0);
  const style = useAnimatedStyle(() => ({
    transform: [{ translateY: interpolate(away.get(), [0, DOCK_PARKED, 1], [0, travel, height]) }],
  }));

  useEffect(() => {
    away.set(
      withTiming(hidden ? 1 : 0, {
        duration: reduceMotion ? 0 : PRESENCE_SLOW_MS,
        easing: PRESENCE_EASE,
      }),
    );
  }, [away, hidden, reduceMotion]);

  return (
    <Animated.View
      pointerEvents={hidden ? "none" : "box-none"}
      importantForAccessibility={hidden ? "no-hide-descendants" : "auto"}
      accessibilityElementsHidden={hidden}
      style={[StyleSheet.absoluteFill, style]}
    >
      {children}
    </Animated.View>
  );
};

export interface DmChatProps {
  readonly partnerId: string;
  readonly person: DmPerson | undefined;
  readonly permalinkId: string | null;
  readonly jump: DmJumpChannel;
}

const DmChatView = ({ partnerId, person, permalinkId, jump }: DmChatProps) => {
  const headerHeight = useSettledHeaderHeight();
  const viewerId = useMyMemberId();
  const extras = useCircleChatEnabled();
  const writable = person !== undefined;
  const pairExtras = extras && partnerId !== viewerId;
  const move = useDmMoveFlow(pairExtras && writable);
  const base = useMemo(() => createDmChatSurface({ partnerId, writable }), [partnerId, writable]);
  const surface = useMemo<ChatSurface>(
    () => ({ ...base, selection: move.selection }),
    [base, move.selection],
  );
  const [replyTo, setReplyTo] = useState<ChatReplyTarget | null>(null);
  const draft: ChatComposerDraftTarget = { scope: "message", targetId: partnerId };
  const restHeight = useChatComposerRestHeight();
  const composer = useComposerHeight(draft, restHeight);
  const sent = useSentHold(composer.height);
  const [sentMessage] = useQuery(
    sent.pending !== null &&
      queries.people.oneSingularMessage({ id: sent.pending, personId: partnerId }),
  );
  const [barHeight, setBarHeight] = useState<number | null>(null);
  const composerInset = sent.heightUntil(sentMessage !== undefined);
  const partnerName = person?.user?.firstName ?? "";
  const placeholder = partnerName
    ? m.dms_chat_composer_placeholder({ name: partnerName })
    : m.dms_chat_composer_placeholder_unnamed();
  const moveMenu = {
    itemsFor: (row: ChatMessageRow) =>
      moveMenuItems({ row, enabled: move.enabled, onStart: move.start }),
  };

  return (
    <View className="flex-1 bg-background">
      <ChatKeyboardScreen>
        <DmMoveMenuContext.Provider value={moveMenu}>
          <DmChatList
            partnerId={partnerId}
            partnerName={partnerName}
            writable={writable}
            extras={extras}
            surface={surface}
            move={move}
            jump={jump}
            permalinkId={permalinkId}
            replyTargetId={replyTo?.messageId ?? null}
            onReply={(row) => setReplyTo(replyTargetOf(row))}
            topInset={headerHeight}
            bottomInset={move.active ? (barHeight ?? composerInset) : composerInset}
          />
        </DmMoveMenuContext.Provider>
        {pairExtras ? (
          <View
            pointerEvents="box-none"
            className="absolute inset-x-0"
            style={{ top: headerHeight }}
          >
            <DmAgreedCard partnerId={partnerId} onJumpToMessage={jump.jump} />
          </View>
        ) : null}
        <ComposerDock hidden={move.active} travel={composer.height}>
          <ChatComposer
            surface={surface}
            draft={draft}
            placeholder={placeholder}
            replyTo={replyTo}
            onClearReply={() => setReplyTo(null)}
            onSent={sent.onSent}
            onHeightChange={composer.onHeightChange}
          />
        </ComposerDock>
        {move.active ? (
          <MoveSelectionBar
            count={move.lines.length}
            capped={move.capped}
            onCancel={move.cancel}
            onMove={move.review}
            onHeightChange={setBarHeight}
          />
        ) : null}
      </ChatKeyboardScreen>
      <MoveToCircleSheet
        open={move.reviewing}
        partnerId={partnerId}
        partnerName={partnerName}
        lines={move.lines}
        onClose={move.closeReview}
        onSent={move.cancel}
      />
    </View>
  );
};

export const DmChat = memo(DmChatView);
