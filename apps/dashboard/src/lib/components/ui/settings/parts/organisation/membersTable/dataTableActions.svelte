<script lang="ts">
  import type { WorkspaceMemberDetails } from "./types";
  import Ellipsis from "@lucide/svelte/icons/ellipsis";
  import { m } from "@reintersect/copy/messages";
  import { Button, DropdownContextMenu } from "@reintersect/ui";
  import { useAuthContext } from "$lib/components/authGuard/context";

  interface Props {
    member: WorkspaceMemberDetails;
    onRemove: (member: WorkspaceMemberDetails) => void;
  }

  const { member, onRemove }: Props = $props();

  const auth = useAuthContext();
  const isMe = $derived(auth.memberId === member.id);
</script>

{#if !isMe && member.role !== "owner"}
  <DropdownContextMenu.Root>
    <DropdownContextMenu.Area>
      <DropdownContextMenu.Button>
        {#snippet child({ props })}
          <Button {...props} variant="ghost" size="icon" class="size-11 @2xl:size-9">
            <span class="sr-only">{m.settings_workspace_members_open_menu()}</span>
            <Ellipsis />
          </Button>
        {/snippet}
      </DropdownContextMenu.Button>
    </DropdownContextMenu.Area>
    <DropdownContextMenu.Content mobileAccessibleLabel={m.settings_workspace_members_open_menu()}>
      <DropdownContextMenu.Item
        destructive
        deferSelectUntilClosed
        onSelect={() => onRemove(member)}
      >
        {m.common_actions_remove_member()}
      </DropdownContextMenu.Item>
    </DropdownContextMenu.Content>
  </DropdownContextMenu.Root>
{/if}
