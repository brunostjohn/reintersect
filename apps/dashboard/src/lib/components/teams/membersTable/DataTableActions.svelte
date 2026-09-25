<script lang="ts">
  import type { TeamRole, TeamVisibility } from "@reintersect/database/zero";
  import Ellipsis from "@lucide/svelte/icons/ellipsis";
  import { m } from "@reintersect/copy/messages";
  import { Button, cn, Dropdown, mergeProps, Tooltip } from "@reintersect/ui";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import DeleteMemberDialog from "$lib/components/teams/membersTable/DeleteMemberDialog.svelte";
  import { getMemberRemovalBlockedReason } from "$lib/components/teams/membersTable/memberRemoval";

  interface Props {
    id: string;
    memberRole: TeamRole;
    slug: string;
    visibility: TeamVisibility;
  }

  const { id, memberRole, slug, visibility }: Props = $props();

  const triggerId = $props.id();

  let openDeleteAlert = $state(false);

  const auth = useAuthContext();
  const isMe = $derived(auth.memberId === id);
  const removalBlockedReason = $derived(
    getMemberRemovalBlockedReason({ isMe, memberRole, visibility }),
  );
  const buttonClass = $derived(
    cn("relative size-8 p-0 text-muted-foreground", {
      "cursor-not-allowed": !!removalBlockedReason,
    }),
  );

  const handleOpenChange = (open: boolean) => {
    if (!removalBlockedReason) openDeleteAlert = open;
  };
</script>

<Dropdown.Root open={openDeleteAlert} onOpenChange={handleOpenChange}>
  <Dropdown.Trigger id={triggerId}>
    {#snippet child({ props: _dropdownProps })}
      <Tooltip.Root delayDuration={300} disabled={!removalBlockedReason}>
        <Tooltip.Trigger id={triggerId}>
          {#snippet child({ props: _tooltipProps })}
            <Button
              {...mergeProps(_tooltipProps, _dropdownProps)}
              variant="ghost"
              size="icon"
              class={buttonClass}
              aria-disabled={removalBlockedReason ? "true" : undefined}
            >
              <span class="sr-only">
                {removalBlockedReason
                  ? m.circles_members_actions_unavailable()
                  : m.circles_members_manage_member()}
              </span>
              <Ellipsis />
            </Button>
          {/snippet}
        </Tooltip.Trigger>
        <Tooltip.Portal to={document.body}>
          <Tooltip.Content side="top" class="max-w-xs whitespace-normal break-words">
            {removalBlockedReason}
          </Tooltip.Content>
        </Tooltip.Portal>
      </Tooltip.Root>
    {/snippet}
  </Dropdown.Trigger>
  {#if !removalBlockedReason}
    <Dropdown.Content>
      <DeleteMemberDialog
        {id}
        {slug}
        bind:open={openDeleteAlert}
        onSuccess={() => (openDeleteAlert = false)}
      />
    </Dropdown.Content>
  {/if}
</Dropdown.Root>
