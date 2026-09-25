<script lang="ts">
  import PlusCircle from "@lucide/svelte/icons/plus-circle";
  import { m } from "@reintersect/copy/messages";
  import { Dialog, Drawer, Dropdown, IsPhone } from "@reintersect/ui";
  import { goto } from "$app/navigation";
  import { resolve } from "$app/paths";
  import { OrganisationForm } from "$lib/components/onboarding";

  interface Props {
    onDone?: () => void;
  }

  const { onDone = () => {} }: Props = $props();

  let open = $state(false);
  const isPhone = new IsPhone();
</script>

{#if isPhone.current}
  <Drawer.Root bind:open>
    <Drawer.Trigger>
      {#snippet child({ props })}
        {@render trigger(props)}
      {/snippet}
    </Drawer.Trigger>
    <Drawer.Content class="max-h-[90dvh]">
      <Drawer.Header class="text-left">
        <Drawer.Title>{m.sidebar_org_create_workspace()}</Drawer.Title>
      </Drawer.Header>
      <div class="overflow-y-auto px-4 pb-6">
        {@render form()}
      </div>
    </Drawer.Content>
  </Drawer.Root>
{:else}
  <Dialog.Root bind:open>
    <Dialog.Trigger>
      {#snippet child({ props })}
        {@render trigger(props)}
      {/snippet}
    </Dialog.Trigger>
    <Dialog.Content>
      <Dialog.Header>
        <Dialog.Title>{m.sidebar_org_create_workspace()}</Dialog.Title>
      </Dialog.Header>
      {@render form()}
    </Dialog.Content>
  </Dialog.Root>
{/if}

{#snippet trigger(props: Record<string, unknown>)}
  <Dropdown.Item {...props} class="gap-2" closeOnSelect={false}>
    <PlusCircle class="m-1 size-6" />
    <p>{m.sidebar_org_create_workspace()}</p>
  </Dropdown.Item>
{/snippet}

{#snippet form()}
  <OrganisationForm
    renderInCard={false}
    onCreated={() => {
      open = false;
      onDone();

      return goto(resolve("/"));
    }}
  />
{/snippet}
