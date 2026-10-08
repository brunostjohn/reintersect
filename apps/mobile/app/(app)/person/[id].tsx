import { m } from "@reintersect/copy/messages";
import { useQuery } from "@reintersect/database/zero/react";
import { queries } from "@reintersect/zero";
import { useLocalSearchParams } from "expo-router";
import { useHeaderHeight } from "expo-router/react-navigation";
import { useState } from "react";
import { View } from "react-native";
import {
  DM_COMPOSER_INITIAL_HEIGHT,
  DMComposer,
  useDMComposerListInset,
} from "@/components/dms/DMComposer";
import { DMThreadList } from "@/components/dms/DMThreadList";
import { DMThreadStatusView, resolveDMThreadStatus } from "@/components/dms/DMThreadStatus";
import { DMProvider } from "@/components/dms/dmContext";
import { PartnerHeader } from "@/components/dms/PartnerHeader";
import { useMessageMenu } from "@/components/dms/useMessageMenu";
import { KeyboardScreen } from "@/components/KeyboardScreen";
import { OfflineBanner } from "@/components/OfflineState";
import { useFirstUnreadMessageId } from "@/hooks/dm/useFirstUnreadMessageId";
import { useMarkThreadRead } from "@/hooks/dm/useMarkThreadRead";
import { useMessageActions } from "@/hooks/dm/useMessageActions";
import { usePaginatedMessages } from "@/hooks/dm/usePaginatedMessages";
import { useViewingDm } from "@/hooks/useRealtimeActivity";
import { useMyMemberId } from "@/lib/member";
import { memberDisplayName } from "@/lib/people";

export default function PersonThread() {
  const { id, messageId } = useLocalSearchParams<{ id: string; messageId?: string }>();
  const partnerId = typeof id === "string" ? id : undefined;
  const myMemberId = useMyMemberId();
  const headerHeight = useHeaderHeight();
  const [composerHeight, setComposerHeight] = useState(DM_COMPOSER_INITIAL_HEIGHT);
  const listBottomInset = useDMComposerListInset(composerHeight);

  useViewingDm(partnerId);

  const [person, personDetails] = useQuery(
    partnerId !== undefined && queries.people.person({ memberId: partnerId }),
  );
  const [conversation] = useQuery(
    partnerId !== undefined && queries.people.conversation({ fromMemberId: partnerId }),
  );

  const {
    handleEndReached,
    handleStartReached,
    loadingOlder,
    loadingNewer,
    messages,
    messagesDetails,
    showOfflineBanner,
    showOfflineState,
    targetIndex,
    targetNotFound,
  } = usePaginatedMessages(partnerId, messageId);

  const firstUnreadMessageId = useFirstUnreadMessageId({
    complete: messagesDetails?.type === "complete",
    conversation,
    messages,
    partnerId,
  });

  useMarkThreadRead({ conversation, messages, partnerId });

  const { toggleReaction } = useMessageActions();
  const messageMenuItems = useMessageMenu({
    myMemberId,
    partnerId: partnerId ?? "",
    toggleReaction,
  });

  if (!partnerId) return null;

  const personNotFound = personDetails?.type === "complete" && person === undefined;
  const status = resolveDMThreadStatus({
    hasConversation: conversation !== undefined,
    messageCount: messages.length,
    personNotFound,
    resultType: messagesDetails?.type,
    showOfflineState,
    targetNotFound,
  });

  return (
    <DMProvider
      partnerId={partnerId}
      toggleReaction={toggleReaction}
      messageMenuItems={messageMenuItems}
    >
      <PartnerHeader
        partnerId={partnerId}
        title={person ? memberDisplayName(person.user) : ""}
        conversation={conversation}
        showMenu={!personNotFound}
      />
      <View className="flex-1 bg-background">
        <KeyboardScreen keyboardVerticalOffset={0}>
          {showOfflineBanner ? (
            <View style={{ paddingTop: headerHeight }}>
              <OfflineBanner />
            </View>
          ) : null}
          {status === "ready" ? (
            <DMThreadList
              messages={messages}
              messageId={messageId}
              partnerId={partnerId}
              firstUnreadMessageId={firstUnreadMessageId}
              targetIndex={targetIndex}
              loadingOlder={loadingOlder}
              loadingNewer={loadingNewer}
              onStartReached={handleStartReached}
              onEndReached={handleEndReached}
              topInset={showOfflineBanner ? 8 : headerHeight + 8}
              bottomInset={listBottomInset}
            />
          ) : (
            <DMThreadStatusView
              status={status}
              partnerName={person ? memberDisplayName(person.user) : m.mobile_dm_person_fallback()}
              topInset={headerHeight}
              bottomInset={listBottomInset}
            />
          )}
          {personNotFound ? null : <DMComposer onHeightChange={setComposerHeight} />}
        </KeyboardScreen>
      </View>
    </DMProvider>
  );
}
