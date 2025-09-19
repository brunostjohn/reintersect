<script lang="ts">
  import { Ellipsis } from "@reintersect/ui/icons";
  import { Button, cn, Dropdown } from "@reintersect/ui";
  import DeleteMemberDialog from "./DeleteMemberDialog.svelte";
  import { useAuthContext } from "$lib/components/AuthGuard.svelte";

  interface Props {
    id: string;
    slug: string;
  }

  const { id, slug }: Props = $props();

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
      {slug}
      bind:open={openDeleteAlert}
      onSuccess={() => (openDeleteAlert = false)}
    />
  </Dropdown.Content>
</Dropdown.Root>
