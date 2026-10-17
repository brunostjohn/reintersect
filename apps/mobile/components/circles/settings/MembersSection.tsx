import type { CircleMemberPageRow } from "@reintersect/zero";
import type { ReactElement, ReactNode } from "react";
import type { ChatRosterRow } from "@/components/connect/ChatRosterSection";
import type { NativeDropdownItem } from "@/components/menus/NativeDropdown";
import type { CardEdge, CircleMembersItem, MemberListRow } from "./types";
import { LegendList } from "@legendapp/list/react-native";
import { m } from "@reintersect/copy/messages";
import { cn } from "@reintersect/ui-react-native";
import { Match } from "effect";
import { UserPlus } from "lucide-react-native";
import { useMemo } from "react";
import { View } from "react-native";
import {
  ChatRosterHeader,
  ChatRosterMemberRow,
  ChatRosterNoteRow,
} from "@/components/connect/ChatRosterSection";
import { ListFooterSpinner } from "@/components/ListFooterSpinner";
import { Icon } from "@/components/native/Icon";
import { MemberRow } from "@/components/settings/MemberRow";
import {
  SettingsListErrorRow,
  SettingsListMessage,
  SettingsListRowSkeleton,
} from "@/components/settings/members/SettingsListStates";
import { SettingsItem } from "@/components/settings/SettingsItem";
import { useTabBarInset } from "@/components/tabBar/TabBarProvider";
import { withListRowKey } from "@/lib/lists/listRowKey";
import { memberDisplayName } from "@/lib/people";

const LOAD_MORE_THRESHOLD = 2;
const LIST_BOTTOM_PADDING = 48;
const SEARCH_BOTTOM_PADDING = 112;
const MEMBER_ROW_ESTIMATE = 56;

export type CircleMembersListItem = CircleMembersItem<CircleMemberPageRow, ChatRosterRow>;

const memberItemKey = (item: CircleMembersListItem) => item.key;

const separated = (edge: CardEdge) => edge === "first" || edge === "middle";

interface MemberCardCellProps {
  edge: CardEdge;
  children: ReactNode;
}

const MemberCardCell = ({ edge, children }: MemberCardCellProps) => (
  <View
    className={cn(
      "mx-4 overflow-hidden border-border border-x",
      (edge === "only" || edge === "first") && "mt-6 rounded-t-xl border-t",
      (edge === "only" || edge === "last") && "rounded-b-xl border-b",
    )}
  >
    {children}
  </View>
);

interface MemberEntryProps {
  row: MemberListRow;
  isMe: boolean;
  edge: CardEdge;
  menuItems: NativeDropdownItem[];
}

const MemberEntry = ({ row, isMe, edge, menuItems }: MemberEntryProps) => (
  <MemberCardCell edge={edge}>
    <MemberRow
      testID={`memberRow-${row.memberId}`}
      memberId={row.memberId}
      user={row.member?.user ?? null}
      name={memberDisplayName(row.member?.user)}
      email={row.member?.user?.email}
      role={row.role}
      isMe={isMe}
      menuItems={menuItems}
      separator={separated(edge)}
    />
  </MemberCardCell>
);

export interface MembersSectionProps {
  items: ReadonlyArray<CircleMembersListItem>;
  header: ReactElement | null;
  searchField: boolean;
  growing: boolean;
  canManage: boolean;
  menuFor: (row: CircleMemberPageRow) => NativeDropdownItem[];
  onAddMember: () => void;
  onEndReached: () => void;
  onRetry: () => void;
  onClearSearch: () => void;
}

export const MembersSection = ({
  items,
  header,
  searchField,
  growing,
  canManage,
  menuFor,
  onAddMember,
  onEndReached,
  onRetry,
  onClearSearch,
}: MembersSectionProps) => {
  const tabBarInset = useTabBarInset();
  const bottomPadding = searchField ? SEARCH_BOTTOM_PADDING : LIST_BOTTOM_PADDING;
  const rowData = useMemo(
    () => ({ canManage, menuFor, onAddMember, onRetry, onClearSearch }),
    [canManage, menuFor, onAddMember, onRetry, onClearSearch],
  );

  const renderItem = ({ item }: { item: CircleMembersListItem }) =>
    Match.value(item).pipe(
      Match.discriminatorsExhaustive("kind")({
        addMember: ({ edge }) => (
          <MemberCardCell edge={edge}>
            <SettingsItem
              testID="circleSettingsAddMember"
              title={m.circles_actions_add_members()}
              leading={<Icon icon={UserPlus} size={16} tone="label" />}
              leadingWidth={36}
              separator={separated(edge)}
              size="regular"
              onPress={onAddMember}
            />
          </MemberCardCell>
        ),
        self: ({ row, edge }) => <MemberEntry row={row} isMe edge={edge} menuItems={[]} />,
        member: ({ row, isMe, edge }) => (
          <MemberEntry
            row={row}
            isMe={isMe}
            edge={edge}
            menuItems={canManage && !isMe && row.role !== "owner" ? menuFor(row) : []}
          />
        ),
        memberSkeleton: ({ index, edge }) => (
          <MemberCardCell edge={edge}>
            <SettingsListRowSkeleton index={index} label={m.circles_members_loading()} />
          </MemberCardCell>
        ),
        membersError: ({ edge }) => (
          <MemberCardCell edge={edge}>
            <SettingsListErrorRow message={m.circles_members_load_failed()} onRetry={onRetry} />
          </MemberCardCell>
        ),
        membersNoMatches: ({ term }) => (
          <SettingsListMessage
            title={m.settings_workspace_members_search_empty({ query: term })}
            action={m.common_actions_clear_search()}
            onAction={onClearSearch}
          />
        ),
        rosterHeader: ({ peer }) => <ChatRosterHeader peer={peer} />,
        rosterNote: ({ peer, note }) => <ChatRosterNoteRow peer={peer} note={note} />,
        rosterMember: ({ member, edge }) => <ChatRosterMemberRow member={member} edge={edge} />,
      }),
    );

  return (
    <LegendList
      testID="circleSettingsMembersScreen"
      accessibilityLabel={m.common_labels_members()}
      data={items}
      extraData={rowData}
      keyExtractor={memberItemKey}
      getItemType={(item) => item.kind}
      renderItem={withListRowKey(memberItemKey, renderItem)}
      recycleItems
      estimatedItemSize={MEMBER_ROW_ESTIMATE}
      contentInsetAdjustmentBehavior="automatic"
      automaticallyAdjustKeyboardInsets
      keyboardDismissMode="interactive"
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ paddingBottom: bottomPadding + tabBarInset }}
      scrollIndicatorInsets={{ bottom: tabBarInset }}
      ListHeaderComponent={header}
      ListFooterComponent={growing ? <ListFooterSpinner /> : null}
      onEndReached={onEndReached}
      onEndReachedThreshold={LOAD_MORE_THRESHOLD}
    />
  );
};
