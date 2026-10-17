import type { SearchBarCommands } from "react-native-screens";
import type {
  InviteTarget,
  MemberSheetTarget,
  WorkspaceMemberRowData,
  WorkspaceMembersFilter,
} from "./types";
import { m } from "@reintersect/copy/messages";
import { Stack } from "expo-router";
import { useRef, useState } from "react";
import { View } from "react-native";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { useScrollEdgeTitle } from "@/hooks/useScrollEdgeTitle";
import { NATIVE_ICONS } from "@/lib/nativeIcons.generated";
import { InviteSheet } from "./InviteSheet";
import { InvitesFeed } from "./InvitesFeed";
import { MemberSheet } from "./MemberSheet";
import { MembersFeed } from "./MembersFeed";
import {
  filterCount,
  filterLabel,
  membersCountLabel,
  membersFilterItems,
  searchTermOf,
} from "./membersFilters";
import { PendingInvitesNudge } from "./PendingInvitesNudge";
import { SettingsListDescription, SettingsListToolbar } from "./SettingsListToolbar";
import { useMembersCounts } from "./useMembersCounts";

const SEARCH_DEBOUNCE_MS = 250;

interface InviteSession {
  readonly key: number;
  readonly visible: boolean;
}

export interface WorkspaceMembersScreenProps {
  initialFilter: WorkspaceMembersFilter | null;
  inviteOnOpen: boolean;
  inviteTarget: InviteTarget;
}

export const WorkspaceMembersScreen = ({
  initialFilter,
  inviteOnOpen,
  inviteTarget,
}: WorkspaceMembersScreenProps) => {
  const searchRef = useRef<SearchBarCommands>(null);
  const titleOptions = useScrollEdgeTitle(m.common_labels_members(), true);
  const counts = useMembersCounts();
  const [filter, setFilter] = useState(initialFilter);
  const [rawSearch, setRawSearch] = useState("");
  const [retry, setRetry] = useState(0);
  const [sheet, setSheet] = useState<MemberSheetTarget | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [invite, setInvite] = useState<InviteSession | null>(
    inviteOnOpen ? { key: 0, visible: true } : null,
  );
  const typed = searchTermOf(rawSearch);
  const debounced = useDebouncedValue(typed, SEARCH_DEBOUNCE_MS);
  const term = typed.length === 0 ? "" : debounced;
  const searching = term.length > 0;
  const pending = filter === "pending";
  const length = filterCount(filter, counts);
  const pendingCount = counts.pending ?? 0;
  const feedKey = `${filter ?? "all"}-${retry}`;
  const expectedCount = searching ? undefined : length;

  const clearSearch = () => {
    searchRef.current?.clearText();
    setRawSearch("");
  };

  const retryFeed = () => setRetry((attempt) => attempt + 1);

  const openMember = (member: WorkspaceMemberRowData, isMe: boolean) => {
    setSheet({ member, isMe });
    setSheetOpen(true);
  };

  const openInvite = () =>
    setInvite((current) => ({ key: (current?.key ?? 0) + 1, visible: true }));

  const closeInvite = () =>
    setInvite((current) => (current === null ? null : { ...current, visible: false }));

  const releaseInvite = () => setInvite((current) => (current?.visible ? current : null));

  const header = (
    <View>
      <SettingsListDescription>
        {m.settings_workspace_members_description()}
      </SettingsListDescription>
      <SettingsListToolbar
        count={membersCountLabel({ filter, length, searching })}
        filter={{
          testID: "settingsMembersFilter",
          label: filterLabel(filter),
          menuLabel: m.settings_workspace_members_filter_label(),
          active: filter !== null,
          items: membersFilterItems({ selected: filter, counts, onSelect: setFilter }),
        }}
      />
      {!(pending || searching) && pendingCount > 0 ? (
        <PendingInvitesNudge count={pendingCount} onPress={() => setFilter("pending")} />
      ) : null}
    </View>
  );

  return (
    <>
      <Stack.Screen options={{ headerLargeTitle: false, ...titleOptions }} />
      <Stack.Toolbar placement="right">
        <Stack.Toolbar.Button
          icon={NATIVE_ICONS["user-plus"]}
          iconRenderingMode="template"
          accessibilityLabel={m.common_labels_invite_people()}
          onPress={openInvite}
        />
      </Stack.Toolbar>
      <Stack.SearchBar
        ref={searchRef}
        hideNavigationBar={false}
        hideWhenScrolling={false}
        autoCapitalize="none"
        placeholder={
          pending
            ? m.settings_workspace_invites_search_placeholder()
            : m.settings_workspace_members_search_placeholder()
        }
        onChangeText={(event) => setRawSearch(event.nativeEvent.text)}
        onCancelButtonPress={() => setRawSearch("")}
      />
      {pending ? (
        <InvitesFeed
          key={feedKey}
          term={term}
          header={header}
          expectedCount={expectedCount}
          onRetry={retryFeed}
          onClearSearch={clearSearch}
        />
      ) : (
        <MembersFeed
          key={feedKey}
          filter={filter}
          term={term}
          header={header}
          expectedCount={expectedCount}
          onOpenMember={openMember}
          onRetry={retryFeed}
          onClearSearch={clearSearch}
          onShowEveryone={() => setFilter(null)}
        />
      )}
      {sheet === null ? null : (
        <MemberSheet
          target={sheet}
          open={sheetOpen}
          onClose={() => setSheetOpen(false)}
          onDismissed={() => setSheet(null)}
        />
      )}
      {invite === null ? null : (
        <InviteSheet
          key={invite.key}
          visible={invite.visible}
          target={inviteTarget}
          onClose={closeInvite}
          onDismissed={releaseInvite}
        />
      )}
    </>
  );
};
