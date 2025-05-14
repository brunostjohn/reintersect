<script lang="ts">
  import { Dialog, Dropdown } from "@reintersect/ui";
  import { PlusCircle } from "@reintersect/ui/icons";
  import { OrganisationForm } from "$lib/components/onboarding";

  interface Props {
    onDone?: () => void;
  }

  const { onDone = () => {} }: Props = $props();

  let open = $state(false);
</script>

<Dialog.Root bind:open>
  <Dialog.Trigger>
    {#snippet child({ props })}
      <Dropdown.Item {...props} closeOnSelect={false}>
        <PlusCircle class="m-1 size-6" />
        <p>Create new workspace</p>
      </Dropdown.Item>
    {/snippet}
  </Dialog.Trigger>
  <Dialog.Content>
    <Dialog.Header>
      <Dialog.Title>Create new workspace</Dialog.Title>
    </Dialog.Header>
    <OrganisationForm
      renderInCard={false}
      onDone={() => {
        open = false;
        onDone();
      }}
    />
  </Dialog.Content>
</Dialog.Root>
