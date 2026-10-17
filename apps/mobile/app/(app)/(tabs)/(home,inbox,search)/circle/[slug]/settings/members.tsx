import type { CircleMemberPageRow } from "@reintersect/zero";
import type { SearchBarCommands } from "react-native-screens";
import type { TeamRole } from "@/components/circles/settings/memberMenu";
import { createId } from "@paralleldrive/cuid2";
import { m } from "@reintersect/copy/messages";
import { useZero } from "@reintersect/database/zero/react";
import { mutators } from "@reintersect/zero";
import { Stack, useLocalSearchParams } from "expo-router";
import { useRef, useState } from "react";
import { View } from "react-native";
import { CircleAddMemberSheet } from "@/components/circles/CircleAddMemberSheet";
import { MembersSection } from "@/components/circles/settings/MembersSection";
import { buildMemberMenuItems } from "@/components/circles/settings/memberMenu";
import { useCircleMembersFeed } from "@/components/circles/settings/useCircleMembersFeed";
import {
  CIRCLE_NOT_FOUND_MESSAGE,
  useCircleSettings,
} from "@/components/circles/settings/useCircleSettings";
import { ChatRosterSource } from "@/components/connect/ChatRosterSection";
import { chatRosterOf } from "@/components/connect/useChatRoster";
import { useCircleConnection } from "@/components/connect/useCircleConnection";
import { NotFoundState } from "@/components/NotFoundState";
import { InsetGroup } from "@/components/native/InsetGroup";
import { searchTermOf } from "@/components/settings/members/membersFilters";
import { SettingsRowSkeleton } from "@/components/settings/SettingsRowSkeleton";
import { useCircleMemberCount } from "@/hooks/useCircleMemberCount";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { useScrollEdgeTitle } from "@/hooks/useScrollEdgeTitle";
import { haptics } from "@/lib/haptics";
import { useMyMemberId } from "@/lib/member";
import { runMutation } from "@/lib/runMutation";

const SEARCH_DEBOUNCE_MS = 200;
const SEARCH_THRESHOLD = 10;

export default function CircleMembersSettingsScreen() {
  const z = useZero();
  const searchRef = useRef<SearchBarCommands>(null);
  const { slug, add } = useLocalSearchParams<{ slug: string; add?: string }>();
  const myMemberId = useMyMemberId();
  const { circle, notFound, isLoading, canManage, iAmOwner } = useCircleSettings(slug);
  const titleOptions = useScrollEdgeTitle(m.common_labels_members(), true);
  const [search, setSearch] = useState("");
  const [adding, setAdding] = useState(add === "1");
  const typed = searchTermOf(search);
  const debounced = useDebouncedValue(typed, SEARCH_DEBOUNCE_MS);
  const term = typed.length === 0 ? "" : debounced;
  const roster = chatRosterOf(useCircleConnection(circle?.id));
  const memberCount = useCircleMemberCount(slug);
  const [searchable] = useState(
    () =>
      memberCount === undefined ||
      memberCount.capped ||
      memberCount.count >= SEARCH_THRESHOLD ||
      roster.peers.some(({ rosterCount }) => rosterCount >= SEARCH_THRESHOLD),
  );
  const showSearch = searchable && !notFound;
  const canAddMembers = canManage && circle?.visibility === "private";
  const feed = useCircleMembersFeed({
    slug,
    term,
    ready: circle !== undefined,
    canAddMembers,
    myMemberId,
    peers: roster.peers,
  });

  const changeRole = (memberId: string, role: TeamRole) => {
    runMutation(z.mutate(mutators.teamMember.updateRole({ memberId, role, teamSlug: slug })));
  };

  const removeMember = (memberId: string) => {
    runMutation(z.mutate(mutators.teamMember.remove({ memberId, teamSlug: slug })));
  };

  const addMembers = (memberIds: ReadonlyArray<string>) => {
    setAdding(false);
    if (memberIds.length === 0) return;
    runMutation(
      z.mutate(
        mutators.teamMember.batchAdd({
          createdAt: Date.now(),
          members: memberIds.map((memberId) => ({
            id: createId(),
            memberId,
            role: "member" as const,
          })),
          slug,
        }),
      ),
      { title: m.circles_add_members_failed() },
    );
    haptics.success();
  };

  const menuFor = (row: CircleMemberPageRow) =>
    circle
      ? buildMemberMenuItems({
          changeRole,
          iAmOwner,
          removeMember,
          row,
          visibility: circle.visibility,
        })
      : [];

  const clearSearch = () => {
    searchRef.current?.clearText();
    setSearch("");
  };

  const header = () => {
    if (notFound) return <NotFoundState message={CIRCLE_NOT_FOUND_MESSAGE} />;
    if (!isLoading) return null;

    return (
      <InsetGroup className="mt-6">
        <SettingsRowSkeleton />
        <SettingsRowSkeleton />
        <SettingsRowSkeleton />
      </InsetGroup>
    );
  };

  return (
    <View className="flex-1 bg-background">
      <Stack.Screen options={{ headerLargeTitle: false, ...titleOptions }} />
      {showSearch ? (
        <Stack.SearchBar
          ref={searchRef}
          placeholder={m.mobile_settings_members_filter_members()}
          autoCapitalize="none"
          hideWhenScrolling={false}
          onChangeText={(event) => setSearch(event.nativeEvent.text)}
          onCancelButtonPress={() => setSearch("")}
        />
      ) : null}
      <MembersSection
        items={feed.items}
        header={header()}
        searchField={showSearch}
        growing={feed.growing}
        canManage={canManage}
        menuFor={menuFor}
        onAddMember={() => setAdding(true)}
        onEndReached={feed.onEndReached}
        onRetry={feed.retry}
        onClearSearch={clearSearch}
      />
      {circle
        ? roster.peers.map((peer) => (
            <ChatRosterSource
              key={peer.id}
              teamId={circle.id}
              peer={peer}
              search={term}
              limit={feed.rosterLimit}
              onResult={feed.reportRoster}
            />
          ))
        : null}
      {canAddMembers ? (
        <CircleAddMemberSheet
          visible={adding}
          title={m.circles_actions_add_members()}
          circleSlug={slug}
          onConfirm={addMembers}
          onClose={() => setAdding(false)}
        />
      ) : null}
    </View>
  );
}
