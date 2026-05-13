<script lang="ts">
  import { Button, Dialog } from "@reintersect/ui";
  import { parseAsBoolean, useQueryState } from "nuqs-svelte";
  import InviteMemberForm from "$lib/components/ui/settings/parts/organisation/membersTable/inviteMemberForm.svelte";

  interface Props {
    disabled?: boolean;
    buttonClass?: string;
  }

  const { disabled = false, buttonClass = "" }: Props = $props();

  const open = useQueryState("invite", parseAsBoolean.withDefault(false));
</script>

<Dialog.Root bind:open={open.current}>
  <Dialog.Trigger>
    {#snippet child({ props })}
      <Button
        aria-label="Invite member"
        {...props}
        class={["ml-auto", buttonClass]}
        variant="secondary"
        {disabled}
        >Invite</Button
      >
    {/snippet}
  </Dialog.Trigger>
  <Dialog.Content class="max-w-xl">
    <Dialog.Header>
      <Dialog.Title>Invite members</Dialog.Title>
      <Dialog.Description>
        They will receive an email to join. Once they accept, they will be added to your Reintersect
        subscription.
      </Dialog.Description>
    </Dialog.Header>
    <div class="pt-1"><InviteMemberForm onInvited={() => (open.current = false)} /></div>
  </Dialog.Content>
</Dialog.Root>
