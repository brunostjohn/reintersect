<script lang="ts">
  import type { TeamVisibility } from "@reintersect/database/zero";
  import Ellipsis from "@lucide/svelte/icons/ellipsis";
  import { Button, cn, Dropdown } from "@reintersect/ui";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import DeleteMemberDialog from "$lib/components/teams/membersTable/DeleteMemberDialog.svelte";

  interface Props {
    id: string;
    slug: string;
    visibility: TeamVisibility;
  }

  const { id, slug, visibility }: Props = $props();

  let openDeleteAlert = $state(false);

  const auth = useAuthContext();
  const isMe = $derived(auth.memberId === id);
</script>

<Dropdown.Root bind:open={openDeleteAlert}>
  <Dropdown.Trigger>
    {#snippet child({ props })}
      <Button
        {...props}
        variant="ghost"
        size="icon"
        class={cn("relative size-8 p-0", { "opacity-0": isMe })}
        disabled={isMe || visibility === "public"}
      >
        <span class="sr-only">Open menu</span>
        <Ellipsis />
      </Button>
    {/snippet}
  </Dropdown.Trigger>
  <Dropdown.Content>
    {#if visibility !== "public"}
      <DeleteMemberDialog
        {id}
        {slug}
        bind:open={openDeleteAlert}
        onSuccess={() => (openDeleteAlert = false)}
      />
    {/if}
  </Dropdown.Content>
</Dropdown.Root>
