<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { Input, IsPhone } from "@reintersect/ui";
  import InviteTrigger from "$lib/components/teams/InviteTrigger.svelte";
  import MemberDrawer from "$lib/components/teams/membersTable/MemberDrawer.svelte";
  import MembersTableDesktop from "$lib/components/teams/membersTable/MembersTableDesktop.svelte";
  import MembersTableError from "$lib/components/teams/membersTable/MembersTableError.svelte";
  import MembersTableLoading from "$lib/components/teams/membersTable/MembersTableLoading.svelte";
  import MembersTableMobile from "$lib/components/teams/membersTable/MembersTableMobile.svelte";
  import MembersTablePagination from "$lib/components/teams/membersTable/MembersTablePagination.svelte";
  import { useMembersTable } from "$lib/components/teams/membersTable/useMembersTable.svelte";

  interface Props {
    slug: string;
  }

  const { slug }: Props = $props();

  const isPhone = new IsPhone();
  const controller = useMembersTable(() => ({ slug }));
</script>

<div aria-busy={controller.refreshing}>
  <div class="flex items-center gap-3 pb-4">
    <Input
      placeholder={m.circles_members_filter_placeholder()}
      class="h-9 min-w-0 flex-1 rounded-md bg-transparent text-base md:max-w-80 md:text-[13px]"
      bind:value={controller.searchValue}
      disabled={controller.controlsDisabled}
    />
    {#if controller.visibility === "private"}
      <InviteTrigger
        class="ml-auto h-9 shrink-0 rounded-md bg-brand-600 px-3.5 text-[13px] text-white shadow-sm hover:bg-brand-700"
        disabled={controller.controlsDisabled}
        {slug}
      />
    {/if}
  </div>

  <div class="space-y-3">
    {#if controller.hasError}
      <MembersTableError hasData={controller.members.length > 0} />
    {/if}

    {#if controller.loading}
      <MembersTableLoading isPhone={isPhone.current} />
    {:else if !controller.hasError || controller.members.length > 0}
      {#if isPhone.current}
        <MembersTableMobile
          members={controller.pageMembers}
          onSelect={controller.openMemberDrawer}
        />
      {:else}
        <MembersTableDesktop
          members={controller.pageMembers}
          myRole={controller.myRole}
          visibility={controller.visibility}
          {slug}
        />
      {/if}

      {#if !isPhone.current || controller.pageCount > 1}
        <MembersTablePagination
          canGoNext={controller.canGoNext}
          canGoPrevious={controller.canGoPrevious}
          onNext={controller.nextPage}
          onPrevious={controller.previousPage}
        />
      {/if}
    {/if}
  </div>
</div>

{#if controller.selectedMemberDetails}
  <MemberDrawer
    bind:open={controller.memberDrawerOpen}
    member={controller.selectedMemberDetails}
    myRole={controller.myRole}
    visibility={controller.visibility}
    {slug}
  />
{/if}
