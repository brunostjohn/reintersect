import type { Favourites } from "@/components/home/homeMenuSections";
import type { useHomeData } from "@/hooks/useHomeData";
import { m } from "@reintersect/copy/messages";
import { useQuery } from "@reintersect/database/zero/react";
import { queries } from "@reintersect/zero";
import { HomeCircleRow } from "@/components/home/HomeCircleRow";
import { ListSection } from "@/components/native/ListSection";

export interface HomeExternalCirclesProps {
  data: ReturnType<typeof useHomeData>;
  favourites: Favourites;
}

export const HomeExternalCircles = ({ data, favourites }: HomeExternalCirclesProps) => {
  const [connected] = useQuery(queries.connect.mine());
  const rows = data.circles.flatMap(({ team, ...membership }) =>
    team?.external
      ? [{ connectPeer: connected.find(({ id }) => id === team.id)?.connectPeer, membership, team }]
      : [],
  );

  if (rows.length === 0) return null;

  return (
    <ListSection
      testID="homeExternalHeader"
      title={m.connect_sidebar_section_external()}
      collapsible
    >
      {rows.map(({ connectPeer, membership, team }) => (
        <HomeCircleRow
          key={membership.id}
          team={team}
          membership={membership}
          connectPeer={connectPeer}
          unreadCount={data.teamUnreadCounts[team.id] ?? 0}
          favourites={favourites}
        />
      ))}
    </ListSection>
  );
};
