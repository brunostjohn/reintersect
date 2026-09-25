<script lang="ts">
  import Ellipsis from "@lucide/svelte/icons/ellipsis";
  import { m } from "@reintersect/copy/messages";
  import { Button, cn, Dropdown } from "@reintersect/ui";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import DeleteMemberDialog from "$lib/components/ui/settings/parts/organisation/membersTable/deleteMemberDialog.svelte";

  interface Props {
    id: string;
  }

  const { id }: Props = $props();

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
        <span class="sr-only">{m.settings_workspace_members_open_menu()}</span>
        <Ellipsis />
      </Button>
    {/snippet}
  </Dropdown.Trigger>
  <Dropdown.Content>
    <DeleteMemberDialog
      {id}
      bind:open={openDeleteAlert}
      onSuccess={() => (openDeleteAlert = false)}
    />
  </Dropdown.Content>
</Dropdown.Root>
