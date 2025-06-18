<script lang="ts">
  import { Ellipsis } from "@reintersect/ui/icons";
  import { Button, cn, Dropdown } from "@reintersect/ui";
  import DeleteMemberDialog from "./DeleteMemberDialog.svelte";
  import { useSession } from "$lib/hooks";

  interface Props {
    id: string;
    teamMemberId: string;
    slug: string;
    limit: number;
    page: number;
  }

  const { id, teamMemberId, slug, limit, page }: Props = $props();

  let openDeleteAlert = $state(false);

  const session = useSession();
  const { member } = $derived(session);
  const isMe = $derived(member?.id === id);
</script>

<Dropdown.Root bind:open={openDeleteAlert}>
  <Dropdown.Trigger>
    {#snippet child({ props })}
      <Button
        {...props}
        variant="ghost"
        size="icon"
        class={cn("relative size-8 p-0", { "opacity-0": isMe })}
        disabled={isMe}
      >
        <span class="sr-only">Open menu</span>
        <Ellipsis />
      </Button>
    {/snippet}
  </Dropdown.Trigger>
  <Dropdown.Content>
    <DeleteMemberDialog
      {id}
      {teamMemberId}
      {slug}
      {limit}
      {page}
      bind:open={openDeleteAlert}
      onSuccess={() => (openDeleteAlert = false)}
    />
  </Dropdown.Content>
</Dropdown.Root>
