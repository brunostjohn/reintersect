import type { ChatComposerDraftTarget } from "@/components/chat/composer/ChatComposer";
import type { Circle } from "@/components/circles/circleContext";
import type { PaneRowState } from "./paneRowStore";
import type { usePaneConversation } from "./usePaneConversation";
import { m } from "@reintersect/copy/messages";
import { useLocalSearchParams } from "expo-router";
import { useMemo } from "react";
import { View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ActivityReasonLine, useActivityItemChrome } from "@/components/activity";
import { ChatComposer, useChatComposerRestHeight } from "@/components/chat/composer/ChatComposer";
import { useComposerHeight } from "@/components/chat/composer/useComposerHeight";
import { useSentHold } from "@/components/chat/composer/useSentHold";
import { ChatExtrasProvider } from "@/components/chat/extras/ChatExtrasProvider";
import { ConversationCorrectionSheets } from "@/components/circleChat/corrections/ConversationCorrectionSheets";
import { useConversationCorrections } from "@/components/circleChat/corrections/useConversationCorrections";
import { useCircleWritable } from "@/components/connect/circleConnectionContext";
import { ChatKeyboardScreen } from "@/components/KeyboardScreen";
import { useAssetPermalink } from "@/components/posts/useAssetPermalink";
import { useSettledHeaderHeight } from "@/hooks/useSettledHeaderHeight";
import { PaneEventList } from "./PaneEventList";
import { PaneHeaderFull } from "./PaneHeaderFull";
import { PaneToolbar } from "./PaneToolbar";
import { PaneWhySheet } from "./PaneWhySheet";
import { PaneActionsContext } from "./paneContext";
import { paneRowKey } from "./paneTimeline";
import { usePaneCollapse } from "./usePaneCollapse";
import { usePaneDecisionJump } from "./usePaneDecisionJump";
import { usePaneInteraction } from "./usePaneInteraction";
import { usePaneLandings } from "./usePaneLandings";
import { usePaneTimeline } from "./usePaneTimeline";

type PaneConversation = ReturnType<typeof usePaneConversation>;

export interface ConversationPaneBodyProps {
  postId: string;
  teamId: string;
  teamSlug: string;
  circleEmoji: Circle["emoji"];
  circleName: Circle["name"];
  conversation: PaneConversation;
  detail: NonNullable<PaneConversation["detail"]>;
}

export const ConversationPaneBody = ({
  postId,
  teamId,
  teamSlug,
  circleEmoji,
  circleName,
  conversation,
  detail,
}: ConversationPaneBodyProps) => {
  const params = useLocalSearchParams<{
    id: string;
    replyId?: string;
    parentReplyId?: string;
    decisionId?: string;
    assetId?: string;
    assetPage?: string;
    call?: string;
  }>();
  const headerHeight = useSettledHeaderHeight();
  const insets = useSafeAreaInsets();
  const writable = useCircleWritable();
  const { card, history } = detail;
  const { opening, decision, decisionBody, agreement, publicSource, post } = conversation;
  const openAt = params.replyId ?? params.parentReplyId ?? null;
  const timeline = usePaneTimeline({ teamId, postId, openAt });
  const { chatWindow, jumpTo, headPresent } = timeline;
  const draft: ChatComposerDraftTarget = { scope: "circleChatPane", targetId: postId, teamId };
  const restHeight = useChatComposerRestHeight();
  const composer = useComposerHeight(draft, restHeight);
  const sent = useSentHold(composer.height);
  const collapse = usePaneCollapse({ window: chatWindow, headPresent });
  const sentLanded =
    sent.pending !== null && collapse.window.rows.some((row) => paneRowKey(row) === sent.pending);
  const composerInset = sent.heightUntil(sentLanded);
  const bottomInset = writable ? composerInset : insets.bottom;
  const interaction = usePaneInteraction({
    teamId,
    teamSlug,
    postId,
    rows: chatWindow.rows,
    jumpTo,
  });
  const decisionJump = usePaneDecisionJump({
    teamId,
    postId,
    decisionId: decisionBody?.id ?? null,
    rows: chatWindow.rows,
    jumpTo,
  });
  const linkedDecisionJump = usePaneDecisionJump({
    teamId,
    postId,
    decisionId: params.decisionId ?? null,
    rows: chatWindow.rows,
    jumpTo,
  });
  const corrections = useConversationCorrections({ teamId, writable });
  const chrome = useActivityItemChrome();
  const replyTargetId = interaction.replyTarget?.messageId ?? null;
  const { extraData } = interaction.extras;
  const { slots, dismissedHints, messageOf } = interaction;

  useAssetPermalink({ postId, assetId: params.assetId, assetPage: params.assetPage });
  usePaneLandings({
    ready: chatWindow.status === "ready",
    permalinked: openAt !== null,
    decisionJump: linkedDecisionJump,
    revealTop: params.call !== undefined,
    toTop: timeline.firstKey === null ? null : timeline.toTop,
    missingKey: chatWindow.missingKey,
  });

  const rowState = useMemo(
    (): PaneRowState => ({
      teamId,
      postId,
      history,
      opening,
      decision: decisionBody,
      agreement,
      replyTargetId,
      flash: timeline.flash,
      headPresent,
      endProven: chatWindow.endProven,
      slots,
      dismissedHints,
      extras: extraData,
      messageOf,
    }),
    [
      teamId,
      postId,
      history,
      opening,
      decisionBody,
      agreement,
      replyTargetId,
      timeline.flash,
      headPresent,
      chatWindow.endProven,
      slots,
      dismissedHints,
      extraData,
      messageOf,
    ],
  );

  const { entry } = chrome;
  const { measureBlock } = collapse;
  const { openWhy } = interaction;
  const { openRename } = corrections;
  const revealCallId = params.call;
  const reason = useMemo(
    () => (entry === undefined ? undefined : <ActivityReasonLine entry={entry} />),
    [entry],
  );
  const headers = useMemo(() => {
    const shared = {
      card,
      history,
      agreement,
      decision,
      decisionJump,
      publicSource,
      teamSlug,
      writable,
      reason,
      onJump: jumpTo,
      onWhy: openWhy,
      onRename: () => openRename(card),
    };

    return {
      full: <PaneHeaderFull {...shared} revealCallId={revealCallId} onBlockLayout={measureBlock} />,
      preview: <PaneHeaderFull {...shared} preview />,
    };
  }, [
    card,
    history,
    agreement,
    decision,
    decisionJump,
    publicSource,
    teamSlug,
    writable,
    reason,
    measureBlock,
    jumpTo,
    openWhy,
    openRename,
    revealCallId,
  ]);

  return (
    <View className="flex-1 bg-background">
      <PaneToolbar
        circleEmoji={circleEmoji}
        circleName={circleName}
        teamId={teamId}
        teamSlug={teamSlug}
        leading={chrome.toolbarItems}
        post={post}
        publicSource={publicSource}
        card={card}
        hasDecision={decision !== null}
        correctionItems={corrections.itemsFor}
        swap={collapse.swap}
        cover={collapse.cover}
      />
      <ChatExtrasProvider extras={interaction.extras}>
        <PaneActionsContext.Provider value={interaction.actions}>
          <ChatKeyboardScreen>
            <View className="flex-1">
              <PaneEventList
                window={collapse.window}
                rowState={rowState}
                header={headers.full}
                preview={headers.preview}
                firstKey={timeline.firstKey}
                surface={interaction.surface}
                scrollOffset={collapse.scrollOffset}
                topInset={headerHeight}
                bottomInset={bottomInset}
              />
            </View>
            {writable ? (
              <ChatComposer
                surface={interaction.surface}
                draft={draft}
                placeholder={m.circle_chat_pane_composer_placeholder()}
                replyTo={interaction.replyTarget}
                onClearReply={interaction.clearReply}
                polls
                onSent={sent.onSent}
                onHeightChange={composer.onHeightChange}
              />
            ) : null}
          </ChatKeyboardScreen>
        </PaneActionsContext.Provider>
      </ChatExtrasProvider>
      <PaneWhySheet why={interaction.why} onClose={interaction.closeWhy} onJump={jumpTo} />
      <ConversationCorrectionSheets {...corrections.sheets} />
      {chrome.sheet}
    </View>
  );
};
