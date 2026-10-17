import type { QueryResultType } from "@reintersect/database/zero";
import type { ReactNode } from "react";
import { m } from "@reintersect/copy/messages";
import { useQuery } from "@reintersect/database/zero/react";
import { NotificationKeys } from "@reintersect/effect/schema";
import { getHostedCircleFeedPageQuery, queries } from "@reintersect/zero";
import { teamHead } from "@reintersect/zero/helpers";
import { useRouter } from "expo-router";
import { useFeatureFlagResult } from "posthog-react-native";
import { useState } from "react";
import { View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { BLOCK_ROW_TYPE, holdsIntegrationBlock } from "@/components/blocks/host/rowHost";
import { CircleComposeAccessory } from "@/components/CircleComposeAccessory";
import { CircleAppStreamsRow } from "@/components/circles/CircleAppStreamsRow";
import { CircleBookmarks } from "@/components/circles/CircleBookmarks";
import { CircleCatchUpStrip } from "@/components/circles/CircleCatchUpStrip";
import { CircleHero } from "@/components/circles/CircleHero";
import {
  CircleScreenChrome,
  useBookmarkEditorState,
} from "@/components/circles/CircleScreenChrome";
import { CircleProvider } from "@/components/circles/circleContext";
import { useCircleHeroScroll } from "@/components/circles/useCircleHeroScroll";
import { EmptyState } from "@/components/EmptyState";
import { ListError } from "@/components/ListError";
import { NotFoundState } from "@/components/NotFoundState";
import { ScrollInsetOverrideBarrier } from "@/components/native/ScrollInsetOverrideBarrier";
import { PostPreview } from "@/components/posts/PostPreview";
import { PostPreviewSkeleton } from "@/components/posts/PostSkeletons";
import { useTabBarInset } from "@/components/tabBar/TabBarProvider";
import { ZeroList } from "@/components/zero";
import { useCircleActivityVisit } from "@/hooks/useCircleActivityVisit";
import { useNotificationRead } from "@/hooks/useNotificationRead";
import { dev } from "@/lib/constants";
import { posthog } from "@/lib/posthog";

type FeedEvent = QueryResultType<typeof queries.hostedBlocks.circleFeed>[number];

const SKELETON_ROWS = [0, 1, 2];

const POST_PREVIEW_ESTIMATE = 120;

const POST_ROW_TYPE = "post";

const feedRowType = (event: FeedEvent) =>
  holdsIntegrationBlock(event.post?.content) ? BLOCK_ROW_TYPE : POST_ROW_TYPE;

interface CircleFeedContentProps {
  slug: string;
  onRetry: () => void;
}

const CircleFeedContent = ({ slug, onRetry }: CircleFeedContentProps) => {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const memoryFlag = useFeatureFlagResult("memoryExtras", posthog);
  const memoryExtrasEnabled = dev || (memoryFlag?.variant ?? memoryFlag?.enabled) === true;
  const [circle, circleDetails] = useQuery(queries.circles.thisCircle({ circleSlug: slug }));
  const { onScroll, pastHero, reveal, ScrollComponent, scrollY } = useCircleHeroScroll();
  const bookmarkEditor = useBookmarkEditorState();
  const tabBarInset = useTabBarInset();
  const feedClearance = { paddingBottom: insets.bottom };

  useNotificationRead(circle ? NotificationKeys.team(circle.id) : undefined);
  const lastLookActivityId = useCircleActivityVisit(
    slug,
    circleDetails.type === "error" ? undefined : (circle ?? undefined),
  );

  const notFound = circleDetails.type === "complete" && !circle;
  const failed = circleDetails.type === "error";

  const banner = () => (
    <>
      <CircleHero
        scrollY={scrollY}
        onPressMembers={() => router.push(`/circle/${slug}/settings/members`)}
      />
      {circle ? (
        <CircleBookmarks teamId={circle.id} slug={slug} onEdit={bookmarkEditor.open} />
      ) : null}
      {memoryExtrasEnabled && circle && lastLookActivityId !== undefined ? (
        <CircleCatchUpStrip circleId={circle.id} lastLookActivityId={lastLookActivityId} />
      ) : null}
      {circle ? <CircleAppStreamsRow teamId={circle.id} slug={slug} /> : null}
    </>
  );

  const scrollFrame = (children: ReactNode) => (
    <ScrollComponent
      contentInsetAdjustmentBehavior="never"
      contentContainerStyle={{ paddingBottom: insets.bottom + tabBarInset }}
      onScroll={onScroll}
    >
      {banner()}
      {children}
    </ScrollComponent>
  );

  const renderBody = () => {
    if (notFound) return <NotFoundState message={m.circles_not_found()} />;
    if (failed) {
      return (
        <ListError
          message={m.mobile_slug_index_couldn_t_load_conversations()}
          action={{ label: m.common_actions_try_again(), onPress: onRetry }}
        />
      );
    }
    if (!circle) return <View className="flex-1" />;
    return (
      <ZeroList<FeedEvent, FeedEvent>
        testID="circleFeedList"
        contentInsetAdjustmentBehavior="never"
        renderScrollComponent={(props) => <ScrollComponent {...props} />}
        onScroll={onScroll}
        estimatedItemSize={POST_PREVIEW_ESTIMATE}
        getPageQuery={(limit, start, dir) =>
          getHostedCircleFeedPageQuery({
            teamId: circle.id,
            dir,
            limit,
            start: start ? { id: start.id, sortPath: start.sortPath } : null,
          })
        }
        getRowKey={(event) => event.id}
        getItemType={feedRowType}
        renderItem={({ item }) =>
          item.post ? (
            <PostPreview post={item.post} currentActivityId={item.activitySortPath} />
          ) : (
            <View />
          )
        }
        beforeItems={banner}
        contentContainerStyle={feedClearance}
        skeleton={() =>
          scrollFrame(
            teamHead(circle).postCount > 0
              ? SKELETON_ROWS.map((row) => <PostPreviewSkeleton key={row} />)
              : null,
          )
        }
        error={() =>
          scrollFrame(
            <ListError
              message={m.mobile_slug_index_couldn_t_load_conversations()}
              action={{ label: m.common_actions_try_again(), onPress: onRetry }}
            />,
          )
        }
        empty={() =>
          scrollFrame(
            <EmptyState
              testID="circleFeedEmptyState"
              size="compact"
              message={m.mobile_circle_feed_empty()}
              detail={m.mobile_circle_feed_empty_detail()}
            />,
          )
        }
      />
    );
  };

  return (
    <CircleProvider slug={slug} circle={circle}>
      <ScrollInsetOverrideBarrier />
      {renderBody()}
      <CircleComposeAccessory slug={slug} circleName={circle?.name} />
      <CircleScreenChrome
        slug={slug}
        circle={circle}
        title={circle?.name ?? ""}
        overHero={circle !== undefined && !pastHero}
        bookmarkEditor={bookmarkEditor}
        reveal={reveal}
      />
    </CircleProvider>
  );
};

export interface CircleFeedProps {
  slug: string;
}

export const CircleFeed = ({ slug }: CircleFeedProps) => {
  const [retry, setRetry] = useState(0);
  return (
    <CircleFeedContent
      key={`${slug}:${retry}`}
      slug={slug}
      onRetry={() => setRetry((current) => current + 1)}
    />
  );
};
