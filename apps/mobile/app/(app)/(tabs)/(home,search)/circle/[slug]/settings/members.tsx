import type { CircleMemberRow, TeamRole } from "@/components/circles/settings/memberMenu";
import { createId } from "@paralleldrive/cuid2";
import { m } from "@reintersect/copy/messages";
import { useQuery, useZero } from "@reintersect/database/zero/react";
import { CONNECT_ROSTER_LIMIT_MAX, mutators, queries } from "@reintersect/zero";
import { Stack, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { CircleAddMemberSheet } from "@/components/circles/CircleAddMemberSheet";
import { MembersSection } from "@/components/circles/settings/MembersSection";
import { buildMemberMenuItems } from "@/components/circles/settings/memberMenu";
import {
  CIRCLE_NOT_FOUND_MESSAGE,
  useCircleSettings,
} from "@/components/circles/settings/useCircleSettings";
import { ChatRosterSection } from "@/components/connect/ChatRosterSection";
import { ROSTER_PAGE_SIZE } from "@/components/connect/chatRoster";
import { chatRosterOf } from "@/components/connect/useChatRoster";
import { useCircleConnection } from "@/components/connect/useCircleConnection";
import { NotFoundState } from "@/components/NotFoundState";
import { InsetGroup } from "@/components/native/InsetGroup";
import { SettingsRowSkeleton } from "@/components/settings/SettingsRowSkeleton";
import { SettingsScaffold } from "@/components/settings/SettingsScaffold";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { haptics } from "@/lib/haptics";
import { useMyMemberId } from "@/lib/member";
import { compareMembers } from "@/lib/people";
import { runMutation } from "@/lib/runMutation";
import { showToast } from "@/lib/toast";

const SEARCH_DEBOUNCE_MS = 200;
const SEARCH_THRESHOLD = 10;

export default function CircleMembersSettingsScreen() {
  const z = useZero();
  const { slug, add } = useLocalSearchParams<{ slug: string; add?: string }>();
  const myMemberId = useMyMemberId();
  const { circle, notFound, isLoading, canManage, iAmOwner } = useCircleSettings(slug);
  const [search, setSearch] = useState("");
  const [adding, setAdding] = useState(add === "1");
  const debouncedSearch = useDebouncedValue(search, SEARCH_DEBOUNCE_MS);
  const [rosterLimit, setRosterLimit] = useState(ROSTER_PAGE_SIZE);
  const roster = chatRosterOf(useCircleConnection(circle?.id));
  const [members] = useQuery(
    queries.circles.members({ circleSlug: slug, searchValue: debouncedSearch.trim() || undefined }),
  );

  const sortedMembers = [...(members ?? []).filter((row) => row.member?.user)].sort(
    compareMembers({
      memberId: (row) => row.memberId,
      myMemberId,
      user: (row) => row.member?.user,
    }),
  );
  const canAddMembers = canManage && circle?.visibility === "private";
  const showSearch =
    search.length > 0 ||
    sortedMembers.length >= SEARCH_THRESHOLD ||
    roster.peers.some(({ rosterCount }) => rosterCount >= SEARCH_THRESHOLD);

  const changeRole = (memberId: string, role: TeamRole) => {
    runMutation(z.mutate(mutators.teamMember.updateRole({ memberId, role, teamSlug: slug })));
  };

  const removeMember = (memberId: string) => {
    runMutation(z.mutate(mutators.teamMember.remove({ memberId, teamSlug: slug })));
  };

  const addMembers = (memberIds: ReadonlyArray<string>) => {
    setAdding(false);
    if (memberIds.length === 0) return;
    const notice = { shown: false };
    const reportFailure = () => {
      if (notice.shown) return;
      notice.shown = true;
      showToast({ kind: "error", title: m.circles_add_members_failed() });
    };
    const result = z.mutate(
      mutators.teamMember.batchAdd({
        createdAt: Date.now(),
        members: memberIds.map((memberId) => ({
          id: createId(),
          memberId,
          role: "member" as const,
        })),
        slug,
      }),
    );
    runMutation(result, { silent: true });
    void result.server.then((settled) => {
      if (settled.type === "error") reportFailure();
    }, reportFailure);
    haptics.success();
  };

  const menuFor = (row: CircleMemberRow) =>
    circle
      ? buildMemberMenuItems({
          changeRole,
          iAmOwner,
          removeMember,
          row,
          visibility: circle.visibility,
        })
      : [];

  return (
    <SettingsScaffold
      testID="circleSettingsMembersScreen"
      title={m.common_labels_members()}
      searchField={Boolean(circle) && showSearch}
      onEndReached={() =>
        setRosterLimit((limit) => Math.min(limit + ROSTER_PAGE_SIZE, CONNECT_ROSTER_LIMIT_MAX))
      }
    >
      {notFound ? <NotFoundState message={CIRCLE_NOT_FOUND_MESSAGE} /> : null}
      {isLoading ? (
        <InsetGroup className="mt-6">
          <SettingsRowSkeleton />
          <SettingsRowSkeleton />
          <SettingsRowSkeleton />
        </InsetGroup>
      ) : null}
      {circle ? (
        <>
          {showSearch ? (
            <Stack.SearchBar
              placeholder={m.mobile_settings_members_filter_members()}
              autoCapitalize="none"
              hideWhenScrolling={false}
              onChangeText={(event) => setSearch(event.nativeEvent.text)}
              onCancelButtonPress={() => setSearch("")}
            />
          ) : null}
          <MembersSection
            members={sortedMembers}
            myMemberId={myMemberId}
            canManage={canManage}
            canAddMembers={canAddMembers}
            onAddMember={() => setAdding(true)}
            menuFor={menuFor}
          />
          {roster.peers.map((peer) => (
            <ChatRosterSection
              key={peer.id}
              teamId={circle.id}
              peer={peer}
              search={debouncedSearch}
              limit={rosterLimit}
            />
          ))}
          {canAddMembers ? (
            <CircleAddMemberSheet
              visible={adding}
              title={m.circles_actions_add_members()}
              excludedMemberIds={new Set(circle.teamMembers.map((row) => row.memberId))}
              onConfirm={addMembers}
              onClose={() => setAdding(false)}
            />
          ) : null}
        </>
      ) : null}
    </SettingsScaffold>
  );
}
