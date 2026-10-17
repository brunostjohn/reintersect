import type { TabBarItem } from "@/components/tabBar/types";
import { m } from "@reintersect/copy/messages";
import { useQuery } from "@reintersect/database/zero/react";
import { queries } from "@reintersect/zero";
import { memberDisplayName } from "@/lib/people";
import { pinnedEntryId } from "@/lib/tabBar/layout";
import { favouriteAgentChats, pinnedCircles, pinnedPeople } from "@/lib/tabBar/pins";

interface QueryDetails {
  readonly type: string;
}

const settled = (details: QueryDetails) => details.type !== "unknown";

export const useTabBarPinnedItems = () => {
  const [memberships, membershipDetails] = useQuery(queries.circles.myCircles());
  const [people, peopleDetails] = useQuery(queries.people.myPeople());
  const [favourites, favouriteDetails] = useQuery(queries.favourites.mine());

  const circles = pinnedCircles(memberships ?? []).map(
    (team): TabBarItem => ({
      id: pinnedEntryId("circle", team.id),
      label: team.name,
      testID: `tab-circle-${team.id}`,
      visual: { type: "emoji", emoji: team.emoji },
      target: { type: "link", path: `/circle/${team.slug}` },
      teamId: team.id,
    }),
  );
  const persons = pinnedPeople(people ?? []).map(
    (person): TabBarItem => ({
      id: pinnedEntryId("person", person.id),
      label: memberDisplayName(person.user),
      testID: `tab-person-${person.id}`,
      visual: { type: "person", memberId: person.id },
      target: { type: "link", path: `/person/${person.id}` },
    }),
  );
  const agentChats = favouriteAgentChats(favourites ?? []).map(
    (chat): TabBarItem => ({
      id: pinnedEntryId("agentChat", chat.id),
      label: chat.title ?? m.common_labels_new_chat(),
      testID: `tab-agentChat-${chat.id}`,
      visual: { type: "agent", conversationId: chat.id },
      target: { type: "link", path: `/agent/${chat.id}` },
    }),
  );

  return {
    items: [...circles, ...persons, ...agentChats],
    ready: [membershipDetails, peopleDetails, favouriteDetails].every(settled),
  };
};
