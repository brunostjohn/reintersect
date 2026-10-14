<script lang="ts">
  import type { TeamRole, TeamVisibility } from "@reintersect/database/zero";
  import type {
    MemberRowUser,
    MemberStatusColumns,
  } from "$lib/components/ui/settings/parts/members/types";
  import { m } from "@reintersect/copy/messages";
  import { userDisplayName } from "@reintersect/effect/clientUtils";
  import { getMemberRemovalBlockedReason } from "$lib/components/teams/membersTable/memberRemoval";
  import RoleSelect from "$lib/components/teams/membersTable/RoleSelect.svelte";
  import MemberListRow from "$lib/components/ui/settings/parts/members/MemberListRow.svelte";
  import MemberListSkeleton from "$lib/components/ui/settings/parts/members/MemberListSkeleton.svelte";
  import { memberStatusOf } from "$lib/components/ui/settings/parts/members/memberStatus";
  import { memberRoleLabel } from "$lib/components/ui/settings/parts/members/roles";

  interface CircleMemberRowMember extends MemberStatusColumns {
    readonly subtitle?: string | null;
    readonly user?: MemberRowUser;
  }

  interface Props {
    memberId: string;
    role: TeamRole;
    member?: CircleMemberRowMember;
    isMe: boolean;
    divided: boolean;
    slug: string;
    myRole: TeamRole;
    visibility: TeamVisibility;
    onopen: () => void;
    onremove?: () => void;
    onrolechange?: (role: TeamRole) => void;
  }

  const {
    memberId,
    role,
    member,
    isMe,
    divided,
    slug,
    myRole,
    visibility,
    onopen,
    onremove,
    onrolechange,
  }: Props = $props();

  let roleFailed = $state(false);

  const canManage = $derived(myRole === "owner" || myRole === "admin");
  const editable = $derived(canManage && !isMe && role !== "owner");
  const removable = $derived(
    canManage &&
      onremove !== undefined &&
      getMemberRemovalBlockedReason({ isMe, memberRole: role, visibility }) === undefined,
  );
</script>

{#if member?.user}
  {@const user = member.user}
  <MemberListRow
    {memberId}
    {user}
    subtitle={member.subtitle}
    status={memberStatusOf(member)}
    {isMe}
    roleLabel={memberRoleLabel(role)}
    {divided}
    error={roleFailed ? m.settings_circle_members_role_update_failed() : undefined}
    removal={removable && onremove
      ? { label: m.circles_members_remove_from_circle(), onremove }
      : undefined}
    roleControl={editable ? roleControl : undefined}
    {onopen}
  />

  {#snippet roleControl()}
    <RoleSelect
      value={role}
      id={memberId}
      {slug}
      {myRole}
      label={m.settings_workspace_member_row_role_for({ name: userDisplayName(user) })}
      bind:failed={roleFailed}
      onchanged={onrolechange}
    />
  {/snippet}
{:else}
  <MemberListSkeleton
    label={m.circles_members_loading()}
    framed={false}
    rows={1}
    leadDivider={divided}
  />
{/if}
