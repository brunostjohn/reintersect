<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import ChatRosterSections from "$lib/components/connect/roster/ChatRosterSections.svelte";
  import InviteTrigger from "$lib/components/teams/InviteTrigger.svelte";
  import CircleSettingsPage from "./CircleSettingsPage.svelte";
  import { CircleMembersList, CircleMembersToolbar, useCircleMembersState } from "./members";

  interface Props {
    slug: string;
  }

  const { slug }: Props = $props();

  const list = useCircleMembersState(() => ({ slug }));
</script>

{#snippet inviteAction()}
  <InviteTrigger
    class="h-9 w-full bg-brand-600 px-3.5 text-[13px] text-white shadow-sm hover:bg-brand-700 @sm/settings:w-auto"
    {slug}
  />
{/snippet}

<CircleSettingsPage
  {slug}
  title={m.common_labels_members()}
  description={m.settings_circle_members_description()}
  actions={list.canManage && list.visibility === "private" ? inviteAction : undefined}
>
  <div class="flex flex-col gap-3">
    <CircleMembersToolbar {list} />
    <CircleMembersList {list} />
  </div>

  {#if list.circleId}
    <ChatRosterSections teamId={list.circleId} class="mt-12" />
  {/if}
</CircleSettingsPage>
