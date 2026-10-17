import type { ReactElement } from "react";
import type { MemberFeedItem, WorkspaceMemberRowData, WorkspaceMembersFilter } from "./types";
import { m } from "@reintersect/copy/messages";
import { getWorkspaceMembersPageQuery, WORKSPACE_MEMBERS_PAGE_SIZE } from "@reintersect/zero";
import { Array, Match } from "effect";
import { useGrowPagination } from "@/hooks/useGrowPagination";
import { useMe } from "@/hooks/useMe";
import { useMyMemberId } from "@/lib/member";
import { listLoadState, memberListItems } from "./memberListItems";
import { pinsSelf, roleForFilter } from "./membersFilters";
import {
  SettingsListEmpty,
  SettingsListErrorRow,
  SettingsListMessage,
  SettingsListRowSkeleton,
} from "./SettingsListStates";
import { SettingsVirtualList } from "./SettingsVirtualList";
import { useMemberActions } from "./useMemberActions";
import { WorkspaceMemberRow } from "./WorkspaceMemberRow";

interface MembersEmptyProps {
  filter: WorkspaceMembersFilter | null;
  term: string;
  onClearSearch: () => void;
  onShowEveryone: () => void;
}

const MembersEmpty = ({ filter, term, onClearSearch, onShowEveryone }: MembersEmptyProps) => {
  if (term.length > 0) {
    return (
      <SettingsListMessage
        title={m.settings_workspace_members_search_empty({ query: term })}
        action={m.common_actions_clear_search()}
        onAction={onClearSearch}
      />
    );
  }
  if (filter === "admins" || filter === "members") {
    return (
      <SettingsListMessage
        title={
          filter === "admins"
            ? m.settings_workspace_members_admins_empty()
            : m.settings_workspace_members_members_empty()
        }
        action={m.settings_workspace_members_show_everyone()}
        onAction={onShowEveryone}
      />
    );
  }

  return (
    <SettingsListEmpty
      title={m.settings_workspace_members_empty_title()}
      body={m.settings_workspace_members_empty_body()}
    />
  );
};

export interface MembersFeedProps extends MembersEmptyProps {
  header: ReactElement;
  expectedCount: number | undefined;
  onOpenMember: (member: WorkspaceMemberRowData, isMe: boolean) => void;
  onRetry: () => void;
}

export const MembersFeed = ({
  filter,
  term,
  header,
  expectedCount,
  onOpenMember,
  onRetry,
  onClearSearch,
  onShowEveryone,
}: MembersFeedProps) => {
  const myMemberId = useMyMemberId();
  const { me } = useMe();
  const actions = useMemberActions();
  const pinned = pinsSelf(filter, term);
  const page = useGrowPagination({
    pageSize: WORKSPACE_MEMBERS_PAGE_SIZE,
    query: (limit) =>
      getWorkspaceMembersPageQuery({
        search: term || undefined,
        role: roleForFilter(filter),
        excludeSelf: pinned || undefined,
        dir: "backward",
        limit,
        start: null,
      }),
  });
  const rows = Array.filter(page.rows ?? [], (row) => row.user !== undefined);
  const state = listLoadState({ detailsType: page.details.type, count: rows.length });
  const items = memberListItems({
    self: pinned && me?.user ? me : undefined,
    rows,
    myMemberId,
    state,
    expectedCount,
    errorMessage: m.settings_workspace_members_load_failed(),
  });

  return (
    <SettingsVirtualList<MemberFeedItem>
      testID="settingsMembersScreen"
      label={m.common_labels_members()}
      items={items}
      header={header}
      empty={
        state === "ready" ? (
          <MembersEmpty
            filter={filter}
            term={term}
            onClearSearch={onClearSearch}
            onShowEveryone={onShowEveryone}
          />
        ) : null
      }
      loadingMore={page.growing}
      onEndReached={page.requestMore}
      renderRow={(item) =>
        Match.value(item).pipe(
          Match.discriminatorsExhaustive("kind")({
            member: ({ member, isMe }) => (
              <WorkspaceMemberRow
                member={member}
                isMe={isMe}
                onOpen={onOpenMember}
                onRemove={actions.confirmRemoval}
              />
            ),
            skeleton: ({ index }) => (
              <SettingsListRowSkeleton
                index={index}
                label={m.settings_workspace_members_loading()}
              />
            ),
            error: ({ message }) => <SettingsListErrorRow message={message} onRetry={onRetry} />,
          }),
        )
      }
    />
  );
};
