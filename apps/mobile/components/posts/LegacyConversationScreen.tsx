import type { LegendListRef, ViewToken } from "@legendapp/list/react-native";
import type { ScrollView } from "react-native";
import type { Post } from "@/components/posts/postContext";
import type { ConversationEvent } from "@/components/posts/TimelineRow";
import { LegendList } from "@legendapp/list/react-native";
import { m } from "@reintersect/copy/messages";
import { useQuery } from "@reintersect/database/zero/react";
import { NotificationKeys } from "@reintersect/effect/schema";
import { queries } from "@reintersect/zero";
import { postCounts } from "@reintersect/zero/helpers";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { Platform, View } from "react-native";
import Animated, { useReducedMotion } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { BLOCK_ROW_TYPE, holdsIntegrationBlock } from "@/components/blocks/host/rowHost";
import { RowLivenessContext, useRowLiveness } from "@/components/blocks/host/rowLiveness";
import { FORMATTING_BAR_SPACE } from "@/components/editor/EnrichedEditor";
import { useKeyboardBarSlotInset } from "@/components/KeyboardBar";
import { KeyboardScreen } from "@/components/KeyboardScreen";
import { ListFooterSpinner } from "@/components/ListFooterSpinner";
import { NotFoundState } from "@/components/NotFoundState";
import { HeaderEdgeDepth } from "@/components/native/HeaderEdgeDepth";
import { presenceFadeIn, presenceFadeOut } from "@/components/native/presenceMotion";
import { useHeaderEdgeScroll } from "@/components/native/useHeaderEdgeScroll";
import { OfflineBanner } from "@/components/OfflineState";
import { ConversationActivityRow } from "@/components/posts/ConversationActivityRow";
import { ConversationComposer } from "@/components/posts/ConversationComposer";
import { ConversationListHeader } from "@/components/posts/ConversationListHeader";
import { ConversationQuoteNavigation } from "@/components/posts/ConversationQuoteNavigation";
import { ConversationRepliesState } from "@/components/posts/ConversationRepliesState";
import { DecisionRevisionSheet } from "@/components/posts/DecisionRevisionSheet";
import { mergedConversationTarget } from "@/components/posts/mergedConversation";
import { useNextThread } from "@/components/posts/NextThreadButton";
import { PostDecisionProvider } from "@/components/posts/PostDecisionProvider";
import { PostExecuteProvider } from "@/components/posts/PostExecuteSheet";
import { PostToolbar } from "@/components/posts/PostToolbar";
import { PostProvider, useThreadTargetState } from "@/components/posts/postContext";
import { useAssetPermalink } from "@/components/posts/useAssetPermalink";
import { useConversationEvents } from "@/components/posts/useConversationEvents";
import { useConversationScrollTargets } from "@/components/posts/useConversationScrollTargets";
import { CONVERSATION_ROW_ESTIMATE } from "@/components/posts/useConversationViewport";
import { useListEndReveal } from "@/components/posts/useListEndReveal";
import { useMarkRepliesRead } from "@/components/posts/useMarkRepliesRead";
import { useThreadFollow } from "@/components/posts/useThreadFollow";
import { useKeyboardVisible } from "@/hooks/useKeyboardVisible";
import { useNotificationRead } from "@/hooks/useNotificationRead";
import { useSettledHeaderHeight } from "@/hooks/useSettledHeaderHeight";
import { withListRowKey } from "@/lib/lists/listRowKey";

const COMPOSER_GAP = 16;
const INITIAL_COMPOSER_HEIGHT = 60;
const LOAD_MORE_THRESHOLD = 2;
const THREAD_MVCP = { data: true };
const THREAD_VIEWABILITY = { id: "threadRead", itemVisiblePercentThreshold: 60 };

const eventKey = (event: ConversationEvent) => event.id;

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

export const LegacyConversationScreen = () => {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const headerHeight = useSettledHeaderHeight();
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
  const reduceMotion = useReducedMotion();
  const mergedInto = mergedConversationTarget(id, post);
  const conversation = useConversationEvents({ post, replyId });
  const replies = conversation.later;
  const { events } = conversation;
  const listRef = useRef<LegendListRef>(null);
  const scrollViewRef = useRef<ScrollView>(null);
  const edge = useHeaderEdgeScroll(scrollViewRef);
  const endReveal = useListEndReveal(listRef);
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
  const [listHeaderHeight, setListHeaderHeight] = useState(0);
  const thread = useThreadTargetState();
  const keyboardVisible = useKeyboardVisible();
  const { liveness, viewabilityConfigCallbackPairs } = useRowLiveness<ConversationEvent>();

  useAssetPermalink({ postId: post?.id, assetId, assetPage });

  useNotificationRead(post ? NotificationKeys.post(post.id) : undefined);

  const topInset = Platform.OS === "ios" ? 0 : headerHeight;
  const bottomSafeArea = Math.max(insets.bottom, 8);
  const formattingSlotInset = useKeyboardBarSlotInset(FORMATTING_BAR_SPACE);
  const listBottomInset = composerHeight - bottomSafeArea + COMPOSER_GAP + formattingSlotInset;
  const adjustedBottomInset = keyboardVisible ? 0 : insets.bottom;
  const follow = useThreadFollow({
    bottomClearance: listBottomInset + adjustedBottomInset,
    bottomInset: adjustedBottomInset,
    events,
    exhausted: replies.exhausted,
    firstItemOffset: topInset + listHeaderHeight,
    headerHeight,
    listRef,
    postId: id,
    requestMore: replies.requestMore,
    teamId: post?.teamId,
    thread,
  });
  const scrollTargets = useConversationScrollTargets({
    listRef,
    scrollViewRef,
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

  const postId = post?.id;
  const teamId = post?.teamId;
  const rowContext = useMemo(
    () => ({ events, postId, teamId, replyId, parentReplyId, call }),
    [events, postId, teamId, replyId, parentReplyId, call],
  );

  useEffect(() => {
    if (mergedInto === undefined) return;
    router.replace({ pathname: "/conversation/[id]", params: { id: mergedInto } });
  }, [mergedInto, router]);

  const handleViewableItemsChanged = (info: { viewableItems: ViewToken<ConversationEvent>[] }) => {
    markRepliesRead(info);
    nextThread.track(info);
  };

  if (mergedInto !== undefined) {
    return (
      <View className="flex-1 bg-background">
        <Stack.Screen options={{ title: "" }} />
      </View>
    );
  }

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
      <PostProvider post={post} threadBlocks={threadBlocks} thread={thread}>
        <PostExecuteProvider>
          <PostDecisionProvider>
            <PostToolbar postId={id} />
            <ConversationQuoteNavigation
              postId={id}
              onRevealPost={() => {
                scrollTargets.revealPostOffset(bodyOffset);
                setBodyFlash((count) => count + 1);
              }}
            >
              <KeyboardScreen>
                <RowLivenessContext value={liveness}>
                  <LegendList
                    {...follow.listProps}
                    ref={listRef}
                    refScrollView={edge.ref}
                    testID="conversationRepliesList"
                    data={events}
                    extraData={rowContext}
                    keyExtractor={eventKey}
                    getItemType={eventRowType}
                    recycleItems
                    estimatedItemSize={CONVERSATION_ROW_ESTIMATE}
                    maintainVisibleContentPosition={THREAD_MVCP}
                    contentInsetAdjustmentBehavior="automatic"
                    contentContainerStyle={{ paddingBottom: listBottomInset, paddingTop: topInset }}
                    alwaysBounceVertical
                    keyboardDismissMode="interactive"
                    keyboardShouldPersistTaps="handled"
                    ListHeaderComponent={
                      <View
                        onLayout={(event) => setListHeaderHeight(event.nativeEvent.layout.height)}
                      >
                        <ConversationListHeader
                          post={post}
                          postDetails={postDetails}
                          decisionId={decisionId}
                          revealCallId={call}
                          onDecisionOffset={scrollTargets.revealDecision}
                          onCallOffset={scrollTargets.revealCall}
                          bodyFlash={bodyFlash}
                          onBodyOffset={setBodyOffset}
                        />
                      </View>
                    }
                    ListEmptyComponent={
                      post ? (
                        <ConversationRepliesState
                          details={replies.details}
                          offline={replies.offline}
                          commentCount={postCounts(post).commentCount}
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
                    onLayout={(event) => {
                      follow.listProps.onLayout(event);
                      endReveal.onLayout(event);
                    }}
                    onContentSizeChange={(width, height) => {
                      scrollTargets.revealReply();
                      follow.listProps.onContentSizeChange(width, height);
                      endReveal.onContentSizeChange(width, height);
                    }}
                    renderItem={withListRowKey(eventKey, ({ item, index }) =>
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
                      ) : null,
                    )}
                    viewabilityConfigCallbackPairs={viewabilityConfigCallbackPairs}
                    onViewableItemsChanged={handleViewableItemsChanged}
                    viewabilityConfig={THREAD_VIEWABILITY}
                  />
                </RowLivenessContext>
                <ConversationComposer
                  postId={id}
                  bottomInset={bottomSafeArea}
                  showNextThread={nextThread.available}
                  nextThreadProgress={endReveal.progress}
                  onNextThread={() => {
                    follow.interrupt();
                    nextThread.jump();
                  }}
                  onViewSentReply={follow.viewSentReply}
                  onReplySent={follow.created}
                  onThreadTargetPress={follow.resume}
                  onHeightChange={setComposerHeight}
                />
              </KeyboardScreen>
            </ConversationQuoteNavigation>
            {post ? <ConversationChrome post={post} decisionId={decisionId} /> : null}
          </PostDecisionProvider>
        </PostExecuteProvider>
      </PostProvider>
      <HeaderEdgeDepth depth={edge.depth} />
      {replies.offline && events.length > 0 ? (
        <Animated.View
          pointerEvents="none"
          className="absolute inset-x-0"
          style={{ top: headerHeight }}
          entering={presenceFadeIn(reduceMotion)}
          exiting={presenceFadeOut(reduceMotion)}
        >
          <OfflineBanner />
        </Animated.View>
      ) : null}
    </View>
  );
};
