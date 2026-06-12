<script lang="ts">
  import Plus from "@lucide/svelte/icons/plus";
  import { Dialog, Drawer, IsPhone, Sidebar } from "@reintersect/ui";
  import TeamsForm from "$lib/components/ui/sidebar/teams/TeamsForm.svelte";

  interface Props {
    open?: boolean;
    /** When true, shows the sidebar “Create new circle” menu control that opens the dialog. */
    showMenuTrigger?: boolean;
  }

  let { open = $bindable(false), showMenuTrigger = false }: Props = $props();
  const isPhone = new IsPhone();
</script>

{#if isPhone.current}
  <Drawer.Root bind:open>
    {#if showMenuTrigger}
      <Drawer.Trigger>
        {#snippet child({ props: drawerProps })}
          {@render trigger(drawerProps)}
        {/snippet}
      </Drawer.Trigger>
    {/if}
    <Drawer.Content class="max-h-[90dvh]">
      <Drawer.Header class="text-left">
        <Drawer.Title>Create new circle</Drawer.Title>
        <Drawer.Description
          >Create a new circle for your team to collaborate in.</Drawer.Description
        >
      </Drawer.Header>
      <div class="overflow-y-auto px-4 pb-6">
        <TeamsForm hideCancel onCancel={() => (open = false)} />
      </div>
    </Drawer.Content>
  </Drawer.Root>
{:else}
  <Dialog.Root bind:open>
    {#if showMenuTrigger}
      <Dialog.Trigger>
        {#snippet child({ props: dialogProps })}
          {@render trigger(dialogProps)}
        {/snippet}
      </Dialog.Trigger>
    {/if}
    <Dialog.Content onCloseAutoFocus={(e) => e.preventDefault()}>
      <Dialog.Header>
        <Dialog.Title>Create new circle</Dialog.Title>
        <Dialog.Description
          >Create a new circle for your team to collaborate in.</Dialog.Description
        >
      </Dialog.Header>
      <TeamsForm onCancel={() => (open = false)} />
    </Dialog.Content>
  </Dialog.Root>
{/if}

{#snippet trigger(props: Record<string, unknown>)}
  <Sidebar.MenuItem>
    <Sidebar.MenuButton
      {...props}
      class="text-muted-foreground hover:text-primary desktop:hover:bg-muted-foreground/25 desktop:data-[active=true]:bg-muted-foreground/25"
    >
      <Plus />
      <span>Create new circle</span>
    </Sidebar.MenuButton>
  </Sidebar.MenuItem>
{/snippet}
