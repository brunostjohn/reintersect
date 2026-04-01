<script lang="ts">
  import Plus from "@lucide/svelte/icons/plus";
  import { Dialog, Sidebar } from "@reintersect/ui";
  import TeamsForm from "$lib/components/ui/sidebar/teams/TeamsForm.svelte";

  interface Props {
    open?: boolean;
    /** When true, shows the sidebar “Create new circle” menu control that opens the dialog. */
    showMenuTrigger?: boolean;
  }

  let { open = $bindable(false), showMenuTrigger = false }: Props = $props();
</script>

<Dialog.Root bind:open>
  {#if showMenuTrigger}
    <Dialog.Trigger>
      {#snippet child({ props: dialogProps })}
        <Sidebar.MenuItem>
          <Sidebar.MenuButton {...dialogProps} class="text-muted-foreground hover:text-primary">
            <Plus />
            <span>Create new circle</span>
          </Sidebar.MenuButton>
        </Sidebar.MenuItem>
      {/snippet}
    </Dialog.Trigger>
  {/if}
  <Dialog.Content onCloseAutoFocus={(e) => e.preventDefault()}>
    <Dialog.Header>
      <Dialog.Title>Create new circle</Dialog.Title>
      <Dialog.Description>Create a new circle for your team to collaborate in.</Dialog.Description>
    </Dialog.Header>
    <TeamsForm onCancel={() => (open = false)} />
  </Dialog.Content>
</Dialog.Root>
