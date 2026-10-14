<script lang="ts">
  import type { WorkspaceMemberRowData } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { userDisplayName } from "@reintersect/effect/clientUtils";
  import MemberListRow from "$lib/components/ui/settings/parts/members/MemberListRow.svelte";
  import MemberListSkeleton from "$lib/components/ui/settings/parts/members/MemberListSkeleton.svelte";
  import { memberStatusOf } from "$lib/components/ui/settings/parts/members/memberStatus";
  import { memberRoleLabel } from "$lib/components/ui/settings/parts/members/roles";
  import RoleSelect from "$lib/components/ui/settings/parts/organisation/membersTable/roleSelect.svelte";

  interface Props {
    member: WorkspaceMemberRowData;
    isMe: boolean;
    divided: boolean;
    onopen: () => void;
    onremove?: () => void;
    onrolechange?: (role: string) => void;
  }

  const { member, isMe, divided, onopen, onremove, onrolechange }: Props = $props();

  let roleFailed = $state(false);

  const locked = $derived(isMe || member.role === "owner");
  const removal = $derived(
    locked || onremove === undefined
      ? undefined
      : { label: m.settings_workspace_members_remove_from_workspace(), onremove },
  );
</script>

{#if member.user}
  {@const user = member.user}
  <MemberListRow
    memberId={member.id}
    {user}
    subtitle={member.subtitle}
    status={memberStatusOf(member)}
    {isMe}
    roleLabel={memberRoleLabel(member.role)}
    {divided}
    error={roleFailed ? m.settings_workspace_members_role_update_failed() : undefined}
    {removal}
    roleControl={locked ? undefined : roleControl}
    {onopen}
  />

  {#snippet roleControl()}
    <RoleSelect
      value={member.role}
      id={member.id}
      label={m.settings_workspace_member_row_role_for({ name: userDisplayName(user) })}
      showError={false}
      bind:failed={roleFailed}
      onchanged={onrolechange}
    />
  {/snippet}
{:else}
  <MemberListSkeleton
    label={m.settings_workspace_members_loading()}
    framed={false}
    rows={1}
    leadDivider={divided}
  />
{/if}
