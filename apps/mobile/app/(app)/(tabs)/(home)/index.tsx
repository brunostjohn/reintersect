import type { HomeAppItem, HomeAppRows, HomeSectionKey } from "@/components/home/types";
import { LegendList } from "@legendapp/list/react-native";
import { m } from "@reintersect/copy/messages";
import { Stack } from "expo-router";
import { useState } from "react";
import { useHomeCatchUp } from "@/components/home/catchUp/useHomeCatchUp";
import { HomeListItem } from "@/components/home/HomeListItem";
import { HomeListProvider } from "@/components/home/HomeListProvider";
import { HomeReadyVeil } from "@/components/home/HomeReadyVeil";
import { HomeToolbar } from "@/components/home/HomeToolbar";
import { homeItems } from "@/components/home/homeItems";
import { useCircleChatPreloads } from "@/components/home/useCircleChatPreloads";
import { useHomeBody } from "@/components/home/useHomeBody";
import { useHomeFavourites } from "@/components/home/useHomeFavourites";
import { useHomePrefetch } from "@/components/home/useHomePrefetch";
import { useHomeReady } from "@/components/home/useHomeReady";
import { useHomeUpcoming } from "@/components/home/useHomeUpcoming";
import { useSetupChecklist } from "@/components/home/useSetupChecklist";
import { useStableItems } from "@/components/home/useStableItems";
import { RowUpgradesProvider } from "@/components/lists/rowUpgrades";
import { HeaderEdgeDepth } from "@/components/native/HeaderEdgeDepth";
import { useHeaderEdgeScroll } from "@/components/native/useHeaderEdgeScroll";
import { useTabBarInset } from "@/components/tabBar/TabBarProvider";
import { useTabReselect } from "@/components/tabBar/useTabReselect";
import { useCircleChatFlag } from "@/hooks/useCircleChatFlag";
import { useFavouriteActions } from "@/hooks/useFavouriteActions";
import { useMe } from "@/hooks/useMe";
import { useRestingScrollTop } from "@/hooks/useRestingScrollTop";
import { useScrollEdgeTitle } from "@/hooks/useScrollEdgeTitle";
import { useListChangeAnimation } from "@/lib/animateListChange";
import { withListRowKey } from "@/lib/lists/listRowKey";

const LIST_BOTTOM_PADDING = 32;
const HOME_ROW_ESTIMATE = 44;
const HOME_MVCP = { data: true };

const homeItemKey = (item: HomeAppItem) => item.key;

const homeItemType = (item: HomeAppItem) => (item.kind === "block" ? item.key : item.kind);

const renderHomeItem = withListRowKey(homeItemKey, ({ item }: { item: HomeAppItem }) => (
  <HomeListItem item={item} />
));

const HomeCircleChatPreloads = (options: Parameters<typeof useCircleChatPreloads>[0]) => {
  useCircleChatPreloads(options);

  return null;
};

export default function Index() {
  const { isAdminOrOwner } = useMe();
  const checklist = useSetupChecklist();
  const chatFlag = useCircleChatFlag();
  const chatEnabled = chatFlag === true;
  const catchUp = useHomeCatchUp(chatEnabled);
  const favouriteActions = useFavouriteActions();
  const body = useHomeBody(favouriteActions);
  const ready = useHomeReady({
    checklistSettled: checklist.settled,
    catchUpSettled: chatEnabled ? catchUp.settled : chatFlag === false,
    bodySettled: body.settled,
  });
  const favourites = useHomeFavourites(favouriteActions);
  const upcoming = useHomeUpcoming();
  const prefetch = useHomePrefetch({ body, upcoming });
  const [collapsed, setCollapsed] = useState<ReadonlySet<HomeSectionKey>>(new Set());
  const headerTitle = useScrollEdgeTitle(m.sidebar_nav_home(), false);
  const tabBarInset = useTabBarInset();
  const restingScroll = useRestingScrollTop();
  const edge = useHeaderEdgeScroll(restingScroll.scrollRef);

  useTabReselect(() => restingScroll.scrollToTop({ animated: true }));

  const toggleSection = (section: HomeSectionKey) =>
    setCollapsed((current) => {
      const next = new Set(current);
      if (!next.delete(section)) next.add(section);
      return next;
    });

  const items = useStableItems(
    homeItems<HomeAppRows>({
      chatEnabled,
      isAdminOrOwner,
      collapsed,
      upcoming: { calls: upcoming.calls, expanded: upcoming.expanded },
      favourites: {
        rows: favourites.favourites,
        failed: favourites.failed,
        editing: favourites.editing,
      },
      body: body.input,
    }),
  );

  useListChangeAnimation(items.map(homeItemKey).join("|"), ready);

  return (
    <>
      <Stack.Screen options={headerTitle} />
      <HomeToolbar />
      <HomeCircleChatPreloads
        circles={body.preloadCircles}
        people={[...body.people.pinned, ...body.people.active]}
        chatEnabled={body.circles.chatEnabled}
        homeReady={ready}
      />
      <HomeListProvider
        isAdminOrOwner={isAdminOrOwner}
        body={body}
        favourites={favourites}
        upcoming={upcoming}
        checklist={checklist}
        catchUp={catchUp}
        prefetch={prefetch.context}
        onToggleSection={toggleSection}
      >
        <RowUpgradesProvider ready={ready}>
          <LegendList
            refScrollView={edge.ref}
            testID="homeBrowseScreen"
            pointerEvents={ready ? "auto" : "none"}
            data={items}
            contentInsetAdjustmentBehavior="automatic"
            contentContainerStyle={{ paddingBottom: LIST_BOTTOM_PADDING + tabBarInset }}
            scrollIndicatorInsets={{ bottom: tabBarInset }}
            scrollEventThrottle={16}
            onScroll={restingScroll.onScroll}
            onScrollBeginDrag={restingScroll.onScrollBeginDrag}
            keyExtractor={homeItemKey}
            getItemType={homeItemType}
            renderItem={renderHomeItem}
            recycleItems
            estimatedItemSize={HOME_ROW_ESTIMATE}
            maintainVisibleContentPosition={HOME_MVCP}
            onViewableItemsChanged={prefetch.visible.onViewableItemsChanged}
            viewabilityConfig={prefetch.visible.viewabilityConfig}
          />
        </RowUpgradesProvider>
        <HomeReadyVeil ready={ready} />
        <HeaderEdgeDepth depth={edge.depth} />
      </HomeListProvider>
      {body.sheets}
      {favourites.sheet}
    </>
  );
}
