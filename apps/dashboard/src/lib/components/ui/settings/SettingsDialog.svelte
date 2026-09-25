<script lang="ts">
  import Settings from "@lucide/svelte/icons/settings";
  import { m } from "@reintersect/copy/messages";
  import { Dialog, mergeProps, Sidebar } from "@reintersect/ui";
  import { parseAsBoolean, useQueryState } from "nuqs-svelte";
  import SettingsDialogContent from "$lib/components/ui/settings/SettingsDialogContent.svelte";

  const isSettingsOpen = useQueryState(
    "settings",
    parseAsBoolean.withDefault(false).withOptions({
      throttleMs: 1000,
    }),
  );
</script>

<Sidebar.MenuItem>
  <Sidebar.MenuButton>
    {#snippet child({ props: sidebarProps })}
      <Dialog.Root bind:open={isSettingsOpen.current}>
        <Dialog.Trigger>
          {#snippet child({ props: dialogProps })}
            <button {...mergeProps(dialogProps, sidebarProps)} type="button">
              <Settings />
              <span>{m.common_labels_settings()}</span>
            </button>
          {/snippet}
        </Dialog.Trigger>
        <Dialog.Content
          class="overflow-hidden p-0 md:max-h-[500px] md:max-w-[700px] lg:max-h-[700px] lg:max-w-[900px] xl:max-w-[1100px] 2xl:max-w-[1300px]"
        >
          <Dialog.Title class="sr-only">{m.common_labels_settings()}</Dialog.Title>
          <Dialog.Description class="sr-only"
            >{m.settings_user_dialog_description()}</Dialog.Description
          >
          <SettingsDialogContent />
        </Dialog.Content>
      </Dialog.Root>
    {/snippet}
  </Sidebar.MenuButton>
</Sidebar.MenuItem>
