<script lang="ts">
  import type { TeamRole, TeamVisibility } from "@reintersect/database/zero";
  import Ellipsis from "@lucide/svelte/icons/ellipsis";
  import { Button, cn, Dropdown } from "@reintersect/ui";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import DeleteMemberDialog from "$lib/components/teams/membersTable/DeleteMemberDialog.svelte";

  interface Props {
    id: string;
    memberRole: TeamRole;
    slug: string;
    visibility: TeamVisibility;
  }

  const { id, memberRole, slug, visibility }: Props = $props();

  let openDeleteAlert = $state(false);

  const auth = useAuthContext();
  const isMe = $derived(auth.memberId === id);
  const isOwner = $derived(memberRole === "owner");
</script>

<Dropdown.Root bind:open={openDeleteAlert}>
  <Dropdown.Trigger>
    {#snippet child({ props: _triggerProps })}
      <Button
        {..._triggerProps}
        variant="ghost"
        size="icon"
        class={cn("relative size-8 p-0", { "opacity-0": isMe || isOwner })}
        disabled={isMe || isOwner || visibility === "public"}
      >
        <span class="sr-only">Open menu</span>
        <Ellipsis />
      </Button>
    {/snippet}
  </Dropdown.Trigger>
  <Dropdown.Content>
    {#if visibility !== "public" && !isOwner}
      <DeleteMemberDialog
        {id}
        {slug}
        bind:open={openDeleteAlert}
        onSuccess={() => (openDeleteAlert = false)}
      />
    {/if}
  </Dropdown.Content>
</Dropdown.Root>
