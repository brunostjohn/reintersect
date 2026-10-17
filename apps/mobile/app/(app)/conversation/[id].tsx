import type { FlashListRef, ViewToken } from "@shopify/flash-list";
import type { Post } from "@/components/posts/postContext";
import type { ConversationEvent } from "@/components/posts/TimelineRow";
import { m } from "@reintersect/copy/messages";
import { useQuery } from "@reintersect/database/zero/react";
import { NotificationKeys } from "@reintersect/effect/schema";
import { queries } from "@reintersect/zero";
import { FlashList } from "@shopify/flash-list";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useHeaderHeight } from "expo-router/react-navigation";
import { useRef, useState } from "react";
import { Platform, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { BLOCK_ROW_TYPE, holdsIntegrationBlock } from "@/components/blocks/host/rowHost";
import { RowLivenessContext, useRowLiveness } from "@/components/blocks/host/rowLiveness";
import { KeyboardScreen } from "@/components/KeyboardScreen";
import { ListFooterSpinner } from "@/components/ListFooterSpinner";
import { NotFoundState } from "@/components/NotFoundState";
import { ConversationActivityRow } from "@/components/posts/ConversationActivityRow";
import { ConversationComposer } from "@/components/posts/ConversationComposer";
import { ConversationListHeader } from "@/components/posts/ConversationListHeader";
import { ConversationQuoteNavigation } from "@/components/posts/ConversationQuoteNavigation";
import { ConversationRepliesState } from "@/components/posts/ConversationRepliesState";
import { DecisionRevisionSheet } from "@/components/posts/DecisionRevisionSheet";
import { useNextThread } from "@/components/posts/NextThreadButton";
import { PostDecisionProvider } from "@/components/posts/PostDecisionProvider";
import { PostExecuteProvider } from "@/components/posts/PostExecuteSheet";
import { PostProvider, useThreadTargetState } from "@/components/posts/postContext";
import { useAssetPermalink } from "@/components/posts/useAssetPermalink";
import { useConversationEvents } from "@/components/posts/useConversationEvents";
import { useConversationScrollTargets } from "@/components/posts/useConversationScrollTargets";
import { useMarkRepliesRead } from "@/components/posts/useMarkRepliesRead";
import { useThreadFollow } from "@/components/posts/useThreadFollow";
import { useKeyboardVisible } from "@/hooks/useKeyboardVisible";
import { useNotificationRead } from "@/hooks/useNotificationRead";
import { ScrollEdgeEffect } from "@/modules/scroll-edge-effect";

const COMPOSER_GAP = 16;
const INITIAL_COMPOSER_HEIGHT = 60;
const LOAD_MORE_THRESHOLD = 2;

const eventRowType = (event: ConversationEvent) =>
  event.kind === "reply" && holdsIntegrationBlock(event.reply?.content)
    ? BLOCK_ROW_TYPE
    : event.kind;

interface ConversationChromeProps {
  post: Post;
  decisionId: string | undefined;
}

const ConversationChrome = ({ post, decisionId }: ConversationChromeProps) => {
  const router = useRouter();
  const [dismissedDecisionId, setDismissedDecisionId] = useState<string | null>(null);
  const revision =
    decisionId !== undefined &&
    decisionId !== post.currentDecision?.id &&
    decisionId !== dismissedDecisionId;

  return revision ? (
    <DecisionRevisionSheet
      decisionId={decisionId}
      postId={post.id}
      teamId={post.teamId}
      onClose={() => setDismissedDecisionId(decisionId)}
      onSelect={(selected) => router.setParams({ decisionId: selected })}
    />
  ) : null;
};

const ConversationContent = () => {
  const insets = useSafeAreaInsets();
  const headerHeight = useHeaderHeight();
  const { id, replyId, parentReplyId, decisionId, assetId, assetPage, call } =
    useLocalSearchParams<{
      id: string;
      replyId?: string;
      parentReplyId?: string;
      decisionId?: string;
      assetId?: string;
      assetPage?: string;
      call?: string;
    }>();
  const [post, postDetails] = useQuery(
    typeof id === "string" && queries.posts.thisPost({ postId: id }),
  );
  const [threadBlocks] = useQuery(
    typeof id === "string" && queries.hostedBlocks.thread({ postId: id }),
  );
  const conversation = useConversationEvents({ post, replyId });
  const replies = conversation.later;
  const { events } = conversation;
  const listRef = useRef<FlashListRef<ConversationEvent>>(null);
  const markRepliesRead = useMarkRepliesRead(post);
  const nextThread = useNextThread({
    listRef,
    events,
    headerHeight,
    exhausted: replies.exhausted,
  });
  const [composerHeight, setComposerHeight] = useState(INITIAL_COMPOSER_HEIGHT);
  const [bodyOffset, setBodyOffset] = useState(0);
  const [bodyFlash, setBodyFlash] = useState(0);
  const thread = useThreadTargetState();
  const keyboardVisible = useKeyboardVisible();
  const { liveness, viewabilityConfigCallbackPairs } = useRowLiveness<ConversationEvent>();

  useAssetPermalink({ postId: post?.id, assetId, assetPage });

  useNotificationRead(post ? NotificationKeys.post(post.id) : undefined);

  const topInset = Platform.OS === "ios" ? 0 : headerHeight;
  const bottomSafeArea = Math.max(insets.bottom, 8);
  const listBottomInset = composerHeight - bottomSafeArea + COMPOSER_GAP;
  const adjustedBottomInset = keyboardVisible ? 0 : insets.bottom;
  const follow = useThreadFollow({
    bottomClearance: listBottomInset + adjustedBottomInset,
    bottomInset: adjustedBottomInset,
    events,
    exhausted: replies.exhausted,
    headerHeight,
    listRef,
    postId: id,
    requestMore: replies.requestMore,
    teamId: post?.teamId,
    thread,
  });
  const scrollTargets = useConversationScrollTargets({
    listRef,
    postId: id,
    replyId,
    decisionId,
    callId: call,
    currentDecisionId: post?.currentDecision?.id,
    hasTargetEvent: conversation.hasTargetEvent,
    targetIndex: conversation.targetIndex,
    targetReady: conversation.earlierSettled,
    eventCount: events.length,
    headerHeight,
    topInset,
  });

  const handleViewableItemsChanged = (info: { viewableItems: ViewToken<ConversationEvent>[] }) => {
    markRepliesRead(info);
    nextThread.track(info);
  };

  if (postDetails.type === "complete" && !post) {
    return (
      <View className="flex-1 bg-background">
        <Stack.Screen options={{ title: "" }} />
        <NotFoundState message={m.circles_conversation_not_found()} />
      </View>
    );
  }

  return (
    <View className="flex-1 bg-background">
      {post ? null : <Stack.Screen options={{ title: "" }} />}
      <PostProvider post={post} threadBlocks={threadBlocks} thread={thread}>
        <PostExecuteProvider>
          <PostDecisionProvider>
            <ConversationQuoteNavigation
              postId={id}
              onRevealPost={() => {
                scrollTargets.revealPostOffset(bodyOffset);
                setBodyFlash((count) => count + 1);
              }}
            >
              <KeyboardScreen>
                <RowLivenessContext value={liveness}>
                  <FlashList
                    {...follow.listProps}
                    ref={listRef}
                    testID="conversationRepliesList"
                    data={events}
                    keyExtractor={(event) => event.id}
                    getItemType={eventRowType}
                    viewabilityConfigCallbackPairs={viewabilityConfigCallbackPairs}
                    contentInsetAdjustmentBehavior="automatic"
                    contentContainerStyle={{ paddingBottom: listBottomInset, paddingTop: topInset }}
                    alwaysBounceVertical
                    keyboardDismissMode="interactive"
                    keyboardShouldPersistTaps="handled"
                    ListHeaderComponent={
                      <ConversationListHeader
                        post={post}
                        postDetails={postDetails}
                        offline={replies.offline && events.length > 0}
                        decisionId={decisionId}
                        revealCallId={call}
                        onDecisionOffset={scrollTargets.revealDecision}
                        onCallOffset={scrollTargets.revealCall}
                        bodyFlash={bodyFlash}
                        onBodyOffset={setBodyOffset}
                      />
                    }
                    ListEmptyComponent={
                      post ? (
                        <ConversationRepliesState
                          details={replies.details}
                          offline={replies.offline}
                          commentCount={post.commentCount}
                        />
                      ) : null
                    }
                    ListFooterComponent={
                      replies.growing && events.length > 0 ? <ListFooterSpinner /> : null
                    }
                    onEndReached={replies.requestMore}
                    onEndReachedThreshold={LOAD_MORE_THRESHOLD}
                    onStartReached={conversation.requestEarlier}
                    onStartReachedThreshold={LOAD_MORE_THRESHOLD}
                    scrollEventThrottle={16}
                    onContentSizeChange={(width, height) => {
                      scrollTargets.revealReply();
                      follow.listProps.onContentSizeChange(width, height);
                    }}
                    renderItem={({ item, index }) =>
                      post ? (
                        <ConversationActivityRow
                          event={item}
                          previousEvent={events[index - 1]}
                          nextEvent={events[index + 1]}
                          postId={post.id}
                          teamId={post.teamId}
                          replyId={replyId}
                          parentReplyId={parentReplyId}
                          threadAuthors={conversation.threadAuthors}
                          highlightCallId={call}
                        />
                      ) : null
                    }
                    onViewableItemsChanged={handleViewableItemsChanged}
                    viewabilityConfig={{ itemVisiblePercentThreshold: 60 }}
                  />
                </RowLivenessContext>
                {post ? (
                  <ConversationComposer
                    postId={post.id}
                    bottomInset={bottomSafeArea}
                    showNextThread={nextThread.available}
                    onNextThread={() => {
                      follow.interrupt();
                      nextThread.jump();
                    }}
                    onViewSentReply={follow.viewSentReply}
                    onReplySent={follow.created}
                    onThreadTargetPress={follow.resume}
                    onHeightChange={setComposerHeight}
                  />
                ) : null}
              </KeyboardScreen>
            </ConversationQuoteNavigation>
            {post ? <ConversationChrome post={post} decisionId={decisionId} /> : null}
          </PostDecisionProvider>
        </PostExecuteProvider>
      </PostProvider>
      <ScrollEdgeEffect
        edge="top"
        effect="hard"
        pointerEvents="none"
        style={{ position: "absolute" }}
      />
    </View>
  );
};

export default function ConversationScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();

  return <ConversationContent key={id} />;
}
