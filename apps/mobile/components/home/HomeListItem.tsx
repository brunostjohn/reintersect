import type { HomeAppItem, HomeBlockKey } from "@/components/home/types";
import { m } from "@reintersect/copy/messages";
import { Match } from "effect";
import { memo } from "react";
import { HomeCatchUp } from "@/components/home/catchUp/HomeCatchUp";
import { HomeAccountLinks } from "@/components/home/HomeAccountLinks";
import { HomeAccountWarnings } from "@/components/home/HomeAccountWarnings";
import { HomeChatImport } from "@/components/home/HomeChatImport";
import { HomeDraftsRow } from "@/components/home/HomeDraftsRow";
import { HomeFavouriteReorder, HomeFavouriteRow } from "@/components/home/HomeFavouriteRow";
import { useHomeUpcomingRows } from "@/components/home/HomeListProvider";
import { HomeSectionHeader } from "@/components/home/HomeSectionHeader";
import {
  HomeAdd,
  HomeSectionEmpty,
  HomeSectionError,
  HomeSeeMore,
} from "@/components/home/HomeSectionRows";
import { HomeSetupChecklist } from "@/components/home/HomeSetupChecklist";
import { HomePeekCircleRow, HomeSidebarCircleRow } from "@/components/home/HomeSidebarCircleRow";
import { HomeSidebarPersonRow } from "@/components/home/HomeSidebarPersonRow";
import { HomeUpcomingCallRow } from "@/components/home/HomeUpcomingCallRow";
import { sameWithin } from "@/components/lists/rowEquality";
import { ListRow } from "@/components/native/ListRow";
import { OfflineState } from "@/components/OfflineState";

const ITEM_DEPTH = 3;

const sameItem = sameWithin(ITEM_DEPTH);

const HomeBlock = ({ block }: { block: HomeBlockKey }) =>
  Match.value(block).pipe(
    Match.when("warnings", () => <HomeAccountWarnings />),
    Match.when("chatImport", () => <HomeChatImport />),
    Match.when("checklist", () => <HomeSetupChecklist />),
    Match.when("catchUp", () => <HomeCatchUp />),
    Match.when("drafts", () => <HomeDraftsRow />),
    Match.when("accountLinks", () => <HomeAccountLinks />),
    Match.when("offline", () => <OfflineState />),
    Match.exhaustive,
  );

interface UpcomingMoreProps {
  expanded: boolean;
  rest: number;
}

const UpcomingMore = ({ expanded, rest }: UpcomingMoreProps) => {
  const { onToggleExpanded } = useHomeUpcomingRows();

  return (
    <ListRow
      testID="homeUpcomingCallsMore"
      title={
        expanded ? m.common_actions_show_fewer() : m.calls_recap_upcoming_see_more({ count: rest })
      }
      tone="secondary"
      onPress={onToggleExpanded}
    />
  );
};

export interface HomeListItemProps {
  item: HomeAppItem;
}

const HomeListRow = ({ item }: HomeListItemProps) =>
  Match.value(item).pipe(
    Match.discriminatorsExhaustive("kind")({
      block: ({ block }) => <HomeBlock block={block} />,
      header: ({ section, open }) => <HomeSectionHeader section={section} open={open} />,
      circle: ({ signal }) => <HomeSidebarCircleRow signal={signal} />,
      peek: ({ signal }) => <HomePeekCircleRow signal={signal} />,
      person: ({ signal }) => <HomeSidebarPersonRow signal={signal} />,
      favourite: ({ favourite, index, count }) => (
        <HomeFavouriteRow favourite={favourite} index={index} count={count} />
      ),
      favouriteReorder: () => <HomeFavouriteReorder />,
      call: ({ entry }) => <HomeUpcomingCallRow entry={entry} />,
      callsMore: ({ expanded, rest }) => <UpcomingMore expanded={expanded} rest={rest} />,
      seeMore: ({ section }) => <HomeSeeMore section={section} />,
      add: ({ section }) => <HomeAdd section={section} />,
      error: ({ section }) => <HomeSectionError section={section} />,
      empty: ({ section }) => <HomeSectionEmpty section={section} />,
    }),
  );

export const HomeListItem = memo(HomeListRow, (prev, next) => sameItem(prev.item, next.item));
