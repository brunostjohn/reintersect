<script lang="ts">
  import { Sidebar, Dialog, mergeProps } from "@reintersect/ui";
  import { Settings } from "@reintersect/ui/icons";
  import { parseAsBoolean, useQueryState } from "nuqs-svelte";
  import SettingsDialogContent from "./SettingsDialogContent.svelte";

  const isSettingsOpen = useQueryState(
    "settings",
    parseAsBoolean.withDefault(false).withOptions({
      throttleMs: 1000,
    })
  );
</script>

<Sidebar.MenuItem>
  <Sidebar.MenuButton>
    {#snippet child({ props: sidebarProps })}
      <Dialog.Root bind:open={isSettingsOpen.current}>
        <Dialog.Trigger>
          {#snippet child({ props: dialogProps })}
            <button {...mergeProps(dialogProps, sidebarProps)}>
              <Settings />
              <span>Settings</span>
            </button>
          {/snippet}
        </Dialog.Trigger>
        <Dialog.Content
          class="overflow-hidden p-0 md:max-h-[500px] md:max-w-[700px] lg:max-h-[700px] lg:max-w-[900px] xl:max-w-[1100px] 2xl:max-w-[1300px]"
        >
          <Dialog.Title class="sr-only">Settings</Dialog.Title>
          <Dialog.Description class="sr-only">Customize your settings here.</Dialog.Description>
          <SettingsDialogContent />
        </Dialog.Content>
      </Dialog.Root>
    {/snippet}
  </Sidebar.MenuButton>
</Sidebar.MenuItem>
