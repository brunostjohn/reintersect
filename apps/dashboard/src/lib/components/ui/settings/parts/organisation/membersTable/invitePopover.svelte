<script lang="ts">
  import { Button, Popover } from "@reintersect/ui";
  import InviteMemberForm from "./inviteMemberForm.svelte";

  interface Props {
    disabled?: boolean;
  }

  const { disabled = false }: Props = $props();

  let open = $state(false);
</script>

<Popover.Root bind:open>
  <Popover.Trigger>
    {#snippet child({ props })}
      <Button {...props} class="ml-auto" variant="secondary" {disabled}>Invite</Button>
    {/snippet}
  </Popover.Trigger>
  <Popover.Content class="w-80 bg-transparent backdrop-blur-lg backdrop-saturate-150">
    <div class="grid gap-4">
      <div class="space-y-2">
        <h4 class="font-medium leading-none">Invite member</h4>
        <p class="text-muted-foreground text-sm">
          Invite a member to your workspace. They will receive an email to join.
        </p>
      </div>
      <InviteMemberForm onInvited={() => (open = false)} />
    </div>
  </Popover.Content>
</Popover.Root>
