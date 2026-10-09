import type { PublicLinkListItem, PublicLinksTab } from "./types";
import { m } from "@reintersect/copy/messages";
import { useQuery, useZero } from "@reintersect/database/zero/react";
import { Text } from "@reintersect/ui-react-native";
import {
  getWorkspacePublicLinksPageQuery,
  mutators,
  PUBLIC_LINKS_PAGE_SIZE,
  queries,
} from "@reintersect/zero";
import { useQueryClient } from "@tanstack/react-query";
import { Array } from "effect";
import { Stack } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { InsetGroup } from "@/components/native/InsetGroup";
import { GroupedSwitchRow } from "@/components/settings/GroupedRows";
import { SettingsMessageRow } from "@/components/settings/SettingsControls";
import { useAgentNoun } from "@/hooks/useAgentNoun";
import { useGrowPagination } from "@/hooks/useGrowPagination";
import { useScrollEdgeTitle } from "@/hooks/useScrollEdgeTitle";
import { confirmDestructive } from "@/lib/confirm";
import { haptics } from "@/lib/haptics";
import { observeMutation } from "@/lib/optimisticMutation";
import { showToast } from "@/lib/toast";
import { PublicLinksList } from "./PublicLinksList";
import { PublicLinksTabSwitch } from "./PublicLinksTabSwitch";
import { publicLinkItem, zeroListState } from "./publicLinkListItems";
import { usePublicLinksSettingsAccess } from "./usePublicLinksSettingsAccess";
import {
  useWorkspacePublicLinkCount,
  useWorkspacePublicRecaps,
  WORKSPACE_PUBLIC_LINK_COUNTS_QUERY_KEY,
  WORKSPACE_PUBLIC_RECAPS_QUERY_KEY,
} from "./useWorkspacePublicRecaps";

const disableBody = (count: number | undefined) => {
  if (count === undefined) return m.public_links_admin_disable_body_all();

  return count > 0
    ? m.public_links_admin_disable_body({ count })
    : m.public_links_admin_disable_body_none();
};

const failWith = (title: string) => (ok: boolean) => {
  if (!ok) showToast({ kind: "error", title });
};

interface WorkspaceLinksHeadingProps {
  count: number | undefined;
}

const WorkspaceLinksHeading = ({ count }: WorkspaceLinksHeadingProps) => (
  <View className="mx-4 mt-8 mb-3 flex-row items-center gap-2">
    <Text accessibilityRole="header" className="font-medium text-[15px] leading-5">
      {m.public_links_admin_list_heading()}
    </Text>
    {count !== undefined && count > 0 ? (
      <Text className="text-[13px] text-muted-foreground tabular-nums">{count}</Text>
    ) : null}
  </View>
);

const WorkspacePublicLinksBody = () => {
  const z = useZero();
  const agentNoun = useAgentNoun();
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<PublicLinksTab>("links");
  const [switchKey, setSwitchKey] = useState(0);
  const [organization, organizationDetails] = useQuery(queries.orgs.current());
  const enabled = organization?.publicLinksEnabled;
  const linkCount = useWorkspacePublicLinkCount(enabled === true);
  const recaps = useWorkspacePublicRecaps(enabled === true && tab === "recaps");
  const links = useGrowPagination({
    pageSize: PUBLIC_LINKS_PAGE_SIZE,
    query: (limit) =>
      enabled === true && getWorkspacePublicLinksPageQuery({ dir: "backward", limit, start: null }),
  });

  const view =
    tab === "links"
      ? {
          list: zeroListState({ page: links, items: Array.map(links.rows ?? [], publicLinkItem) }),
          emptyTitle: m.public_links_admin_empty_title(),
          emptyBody: m.public_links_admin_empty_body(),
        }
      : {
          list: recaps.list,
          emptyTitle: m.public_links_admin_recaps_empty_title(),
          emptyBody: m.public_links_admin_recaps_empty_body(),
        };

  const setEnabled = (next: boolean) =>
    void observeMutation(() =>
      z.mutate(mutators.org.setPublicLinksEnabled({ enabled: next })),
    ).confirmed.then(failWith(m.public_links_admin_save_failed()));

  const change = (next: boolean) => {
    if (next) {
      haptics.select();
      void queryClient.resetQueries({ queryKey: WORKSPACE_PUBLIC_RECAPS_QUERY_KEY });
      void queryClient.resetQueries({ queryKey: WORKSPACE_PUBLIC_LINK_COUNTS_QUERY_KEY });
      setEnabled(true);

      return;
    }

    setSwitchKey((key) => key + 1);
    confirmDestructive({
      title: m.public_links_admin_disable_title(),
      message: disableBody(linkCount),
      confirmLabel: m.public_links_admin_disable_action(),
      onConfirm: () => setEnabled(false),
    });
  };

  const stop = (item: PublicLinkListItem) => {
    if (item.kind === "callRecap") {
      recaps.stop(item.id);

      return;
    }

    void observeMutation(() => z.mutate(mutators.publicLinks.stop({ id: item.id })))
      .confirmed.then(failWith(m.public_links_stop_failed()))
      .then(() =>
        queryClient.invalidateQueries({ queryKey: WORKSPACE_PUBLIC_LINK_COUNTS_QUERY_KEY }),
      );
  };

  if (organizationDetails.type !== "error" && enabled === undefined) return null;

  return (
    <PublicLinksList
      testID="workspacePublicLinksSettingsScreen"
      header={
        organizationDetails.type === "error" ? (
          <InsetGroup>
            <SettingsMessageRow tone="destructive" title={m.public_links_settings_load_failed()} />
          </InsetGroup>
        ) : (
          <View>
            <InsetGroup footer={enabled ? undefined : m.public_links_admin_off_hint()}>
              <GroupedSwitchRow
                key={switchKey}
                testID="workspacePublicLinksSwitch"
                label={m.public_links_admin_switch_label()}
                subtitle={m.public_links_admin_switch_hint({ noun: agentNoun.lower })}
                value={enabled === true}
                onValueChange={change}
              />
            </InsetGroup>
            {enabled ? (
              <>
                <WorkspaceLinksHeading count={linkCount} />
                <PublicLinksTabSwitch tab={tab} onChange={setTab} className="mx-4 mb-4" />
              </>
            ) : null}
          </View>
        )
      }
      list={enabled === true && organizationDetails.type !== "error" ? view.list : null}
      emptyTitle={view.emptyTitle}
      emptyBody={view.emptyBody}
      surface="settings_workspace"
      showSharer
      onStop={stop}
    />
  );
};

export const WorkspacePublicLinks = () => {
  const allowed = usePublicLinksSettingsAccess("workspace");
  const titleOptions = useScrollEdgeTitle(m.public_links_settings_title(), true);

  return (
    <>
      <Stack.Screen options={{ headerLargeTitle: false, ...titleOptions }} />
      {allowed ? <WorkspacePublicLinksBody /> : null}
    </>
  );
};
