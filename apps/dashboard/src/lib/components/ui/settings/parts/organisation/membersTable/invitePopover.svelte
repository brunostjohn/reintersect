<script lang="ts">
  import { Button, Dialog, Drawer, IsPhone } from "@reintersect/ui";
  import { parseAsBoolean, useQueryState } from "nuqs-svelte";
  import InviteMemberForm from "$lib/components/ui/settings/parts/organisation/membersTable/inviteMemberForm.svelte";

  interface Props {
    disabled?: boolean;
    buttonClass?: string;
  }

  const { disabled = false, buttonClass = "" }: Props = $props();

  const open = useQueryState("invite", parseAsBoolean.withDefault(false));
  const isPhone = new IsPhone();

  const closeInvite = () => {
    open.current = false;
  };
</script>

{#if isPhone.current}
  <Drawer.Root bind:open={open.current} fixed repositionInputs={false}>
    <Drawer.Trigger>
      {#snippet child({ props })}
        {@render trigger(props)}
      {/snippet}
    </Drawer.Trigger>
    <Drawer.Content class="max-h-[90dvh] overflow-hidden border-0">
      <Drawer.Header class="shrink-0 text-left">
        <Drawer.Title>Invite members</Drawer.Title>
        <Drawer.Description>
          They will receive an email to join. Once they accept, they will be added to your
          Reintersect subscription.
        </Drawer.Description>
      </Drawer.Header>
      <div class="min-h-0 overflow-y-auto px-4 pb-6 pt-1">
        <InviteMemberForm onInvited={closeInvite} />
      </div>
    </Drawer.Content>
  </Drawer.Root>
{:else}
  <Dialog.Root bind:open={open.current}>
    <Dialog.Trigger>
      {#snippet child({ props })}
        {@render trigger(props)}
      {/snippet}
    </Dialog.Trigger>
    <Dialog.Content class="max-w-xl">
      <Dialog.Header>
        <Dialog.Title>Invite members</Dialog.Title>
        <Dialog.Description>
          They will receive an email to join. Once they accept, they will be added to your
          Reintersect subscription.
        </Dialog.Description>
      </Dialog.Header>
      <div class="pt-1"><InviteMemberForm onInvited={closeInvite} /></div>
    </Dialog.Content>
  </Dialog.Root>
{/if}

{#snippet trigger(props: Record<string, unknown>)}
  <Button
    aria-label="Invite member"
    {...props}
    class={["ml-auto", buttonClass]}
    variant="secondary"
    {disabled}
    >Invite</Button
  >
{/snippet}
