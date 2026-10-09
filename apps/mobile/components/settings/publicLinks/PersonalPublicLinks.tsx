import type { PublicLinkListItem, PublicLinksTab } from "./types";
import { m } from "@reintersect/copy/messages";
import { useQuery, useZero } from "@reintersect/database/zero/react";
import {
  getMyPublicLinksPageQuery,
  getMyPublicRecapsPageQuery,
  mutators,
  PUBLIC_LINKS_PAGE_SIZE,
  queries,
} from "@reintersect/zero";
import { Array } from "effect";
import { Stack } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { GroupedMessage } from "@/components/settings/GroupedRows";
import { useAgentNoun } from "@/hooks/useAgentNoun";
import { useGrowPagination } from "@/hooks/useGrowPagination";
import { useScrollEdgeTitle } from "@/hooks/useScrollEdgeTitle";
import { observeMutation } from "@/lib/optimisticMutation";
import { showToast } from "@/lib/toast";
import { PublicLinksList } from "./PublicLinksList";
import { PublicLinksTabSwitch } from "./PublicLinksTabSwitch";
import { publicLinkItem, publicRecapItem, zeroListState } from "./publicLinkListItems";
import { usePublicLinksSettingsAccess } from "./usePublicLinksSettingsAccess";

const PersonalPublicLinksBody = () => {
  const z = useZero();
  const agentNoun = useAgentNoun();
  const [tab, setTab] = useState<PublicLinksTab>("links");
  const [organization] = useQuery(queries.orgs.current());
  const links = useGrowPagination({
    pageSize: PUBLIC_LINKS_PAGE_SIZE,
    query: (limit) => getMyPublicLinksPageQuery({ dir: "backward", limit, start: null }),
  });
  const recaps = useGrowPagination({
    pageSize: PUBLIC_LINKS_PAGE_SIZE,
    query: (limit) => getMyPublicRecapsPageQuery({ dir: "backward", limit, start: null }),
  });

  const view =
    tab === "links"
      ? {
          list: zeroListState({ page: links, items: Array.map(links.rows ?? [], publicLinkItem) }),
          emptyTitle: m.public_links_settings_empty_title(),
          emptyBody: m.public_links_settings_empty_body({ nounIndefinite: agentNoun.indefinite }),
        }
      : {
          list: zeroListState({
            page: recaps,
            items: Array.filterMap(recaps.rows ?? [], publicRecapItem),
          }),
          emptyTitle: m.public_links_settings_recaps_empty_title(),
          emptyBody: m.public_links_settings_recaps_empty_body(),
        };

  const stop = (item: PublicLinkListItem) => {
    const { confirmed } = observeMutation(() =>
      item.kind === "callRecap"
        ? z.mutate(mutators.calls.unshareRecap({ callId: item.id }))
        : z.mutate(mutators.publicLinks.stop({ id: item.id })),
    );

    void confirmed.then((ok) => {
      if (!ok) showToast({ kind: "error", title: m.public_links_stop_failed() });
    });
  };

  return (
    <PublicLinksList
      testID="publicLinksSettingsScreen"
      header={
        <View>
          {organization?.publicLinksEnabled === false ? (
            <GroupedMessage>{m.public_links_settings_off_notice()}</GroupedMessage>
          ) : null}
          <PublicLinksTabSwitch tab={tab} onChange={setTab} className="mx-4 mt-6 mb-4" />
        </View>
      }
      list={view.list}
      emptyTitle={view.emptyTitle}
      emptyBody={view.emptyBody}
      surface="settings_personal"
      onStop={stop}
    />
  );
};

export const PersonalPublicLinks = () => {
  const allowed = usePublicLinksSettingsAccess("personal");
  const titleOptions = useScrollEdgeTitle(m.public_links_settings_title(), true);

  return (
    <>
      <Stack.Screen options={{ headerLargeTitle: false, ...titleOptions }} />
      {allowed ? <PersonalPublicLinksBody /> : null}
    </>
  );
};
