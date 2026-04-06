<script lang="ts">
  import { Button, Popover } from "@reintersect/ui";
  import { parseAsBoolean, useQueryState } from "nuqs-svelte";
  import InviteMemberForm from "$lib/components/ui/settings/parts/organisation/membersTable/inviteMemberForm.svelte";

  interface Props {
    disabled?: boolean;
  }

  const { disabled = false }: Props = $props();

  const open = useQueryState("invite", parseAsBoolean.withDefault(false));
</script>

<Popover.Root bind:open={open.current}>
  <Popover.Trigger>
    {#snippet child({ props })}
      <Button aria-label="Invite member" {...props} class="ml-auto" variant="secondary" {disabled}
        >Invite</Button
      >
    {/snippet}
  </Popover.Trigger>
  <Popover.Content class="w-80 bg-transparent backdrop-blur-lg backdrop-saturate-150">
    <div class="grid gap-4">
      <div class="space-y-2">
        <h4 class="font-medium leading-none">Invite member</h4>
        <p class="text-sm text-muted-foreground">
          They will receive an email to join. Once they accept, they will be added to your
          Reintersect subscription.
        </p>
      </div>
      <InviteMemberForm onInvited={() => (open.current = false)} />
    </div>
  </Popover.Content>
</Popover.Root>
