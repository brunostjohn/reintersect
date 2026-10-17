import type { ChatReplyTarget, ChatSurface } from "@/components/chat/model/surface";
import type { Circle } from "@/components/circles/circleContext";
import type { useCircleChatStream } from "./useCircleChatStream";
import { m } from "@reintersect/copy/messages";
import { Array, Option } from "effect";
import { useMemo, useState } from "react";
import { View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useChatComposerRestHeight } from "@/components/chat/composer/ChatComposer";
import { useComposerHeight } from "@/components/chat/composer/useComposerHeight";
import { useSentHold } from "@/components/chat/composer/useSentHold";
import { useSurfaceReactions } from "@/components/chat/model/surfaceHooks";
import { LoopStrip } from "@/components/circleChat/machine/LoopStrip";
import { useCircleChatMachine } from "@/components/circleChat/machine/useCircleChatMachine";
import { useCircleConnectionState } from "@/components/connect/circleConnectionContext";
import { ChatKeyboardScreen } from "@/components/KeyboardScreen";
import { ListError } from "@/components/ListError";
import { useSettledHeaderHeight } from "@/hooks/useSettledHeaderHeight";
import { CIRCLE_CHAT_BANNER_GAP, CircleChatBanners } from "./CircleChatBanners";
import { CircleChatComposerBar, circleChatComposerDraft } from "./CircleChatComposerBar";
import { CircleChatStream } from "./CircleChatStream";
import { replyTargetOf, streamRowKey } from "./circleStreamRows";
import { useCircleChatOpenFocus } from "./useCircleChatOpenFocus";
import { useCircleChatRowCallbacks } from "./useCircleChatRowCallbacks";
import { useLoopStripInset } from "./useLoopStripInset";
import { useOpenCircleConversation } from "./useOpenCircleConversation";

export interface CircleChatBodyProps {
  readonly slug: string;
  readonly circle: Circle;
  readonly surface: ChatSurface;
  readonly stream: ReturnType<typeof useCircleChatStream>;
  readonly focusComposer: boolean;
}

export const CircleChatBody = ({
  slug,
  circle,
  surface,
  stream,
  focusComposer,
}: CircleChatBodyProps) => {
  const teamId = circle.id;
  const { chatWindow, membership, rows } = stream;
  const headerHeight = useSettledHeaderHeight();
  const insets = useSafeAreaInsets();
  const connection = useCircleConnectionState();
  const [replyTarget, setReplyTarget] = useState<ChatReplyTarget | null>(null);
  const restHeight = useChatComposerRestHeight();
  const composerStack = useComposerHeight(circleChatComposerDraft(teamId), restHeight);
  const [bannerHeight, setBannerHeight] = useState(0);
  const sent = useSentHold(composerStack.height);
  const sentLanded =
    sent.pending !== null && chatWindow.rows.some((row) => streamRowKey(row) === sent.pending);
  const composerInset = sent.heightUntil(sentLanded);

  const reactions = useSurfaceReactions(surface);
  const openConversation = useOpenCircleConversation(teamId);
  const callbacks = useCircleChatRowCallbacks({
    teamId,
    teamSlug: slug,
    reactions,
    scrollToKey: chatWindow.scrollToKey,
    openConversation,
  });
  const chatRows = useMemo(
    () => Array.filterMap(chatWindow.rows, (entry) => Option.fromNullable(rows.rowOf(entry))),
    [chatWindow.rows, rows],
  );
  const machine = useCircleChatMachine({
    teamId,
    teamSlug: slug,
    membership,
    rows: chatRows,
    jumpToMessage: chatWindow.scrollToKey,
    openConversation,
    onPressStatus: callbacks.onPressStatus,
  });

  const composerShown = !circle.external || connection.writable;
  const peeking =
    membership !== undefined && membership.joinedAt == null && circle.visibility === "public";
  const bannerInset = bannerHeight > 0 ? bannerHeight + CIRCLE_CHAT_BANNER_GAP : 0;
  const ready = chatWindow.status === "ready";
  const openFocus = useCircleChatOpenFocus({
    armed:
      focusComposer && connection.writable && !peeking && (!circle.external || connection.complete),
  });
  const focusRequest = openFocus.request;
  const stripInset = useLoopStripInset({ teamId, since: machine.loopStrip.since, ready });
  const stripTop = headerHeight + bannerInset;
  const topInset = stripTop + stripInset;
  const bottomInset = composerShown ? composerInset : insets.bottom;

  return (
    <ChatKeyboardScreen arriving={openFocus.arriving}>
      {chatWindow.status === "error" ? (
        <View
          className="flex-1 justify-center"
          style={{ paddingTop: topInset, paddingBottom: bottomInset }}
        >
          <ListError
            message={m.circle_chat_stream_load_failed()}
            action={{ label: m.common_actions_try_again(), onPress: chatWindow.retry }}
          />
        </View>
      ) : (
        <CircleChatStream
          teamId={teamId}
          teamSlug={slug}
          surface={surface}
          stream={stream}
          machine={machine}
          callbacks={callbacks}
          replyTargetId={replyTarget?.messageId ?? null}
          onReply={(row) => setReplyTarget(replyTargetOf(row))}
          onOpenConversation={openConversation}
          topInset={topInset}
          bottomInset={bottomInset}
        />
      )}
      {ready ? <LoopStrip {...machine.loopStrip} top={stripTop} /> : null}
      <CircleChatBanners
        teamId={teamId}
        permalinkMissing={chatWindow.missingKey !== null}
        headerHeight={headerHeight}
        height={bannerHeight}
        edgeKey={ready ? chatWindow.generation : null}
        onHeightChange={setBannerHeight}
      />
      {composerShown ? (
        <CircleChatComposerBar
          teamId={teamId}
          circleName={circle.name}
          peeking={peeking}
          surface={surface}
          nudge={machine.nudge}
          replyTarget={replyTarget}
          onClearReply={() => setReplyTarget(null)}
          focusRequest={focusRequest}
          onPressIn={machine.focus.clear}
          onSent={sent.onSent}
          onHeightChange={composerStack.onHeightChange}
        />
      ) : null}
    </ChatKeyboardScreen>
  );
};
