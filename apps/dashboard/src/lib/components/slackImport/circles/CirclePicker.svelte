<script lang="ts">
  import { COMPACT_MENU_CONTENT_CLASS, cn, Drawer, Popover, useIsPhone } from "@reintersect/ui";
  import CircleCommand from "./CircleCommand.svelte";
  import { useWorkbench } from "./workbench.svelte";

  const workbench = useWorkbench();
  const { ui, actions } = workbench;
  const isPhone = useIsPhone();

  const request = $derived(ui.picker.request);
  const title = $derived(request === null ? "" : actions.pickerTitle(request));

  const pick = (key: string) => {
    const pending = request;

    if (pending === null) return;

    ui.picker.close();
    workbench.pick(pending, key);
  };

  const setOpen = (open: boolean) => {
    if (!open) ui.picker.close();
  };

  const returnFocus = (event: Event) => {
    event.preventDefault();
    ui.picker.restoreFocus();
  };
</script>

{#if isPhone.current}
  <Drawer.Root bind:open={() => ui.picker.open, setOpen}>
    <Drawer.Content class="max-h-[85dvh]" onCloseAutoFocus={returnFocus}>
      <Drawer.Title class="px-4 pb-1 pt-3 text-[13px] font-medium">{title}</Drawer.Title>
      {#if request !== null}
        <div class="min-h-0 px-2 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <CircleCommand {request} label={title} listClass="max-h-[60dvh]" onPick={pick} />
        </div>
      {/if}
    </Drawer.Content>
  </Drawer.Root>
{:else}
  <Popover.Root bind:open={() => ui.picker.open, setOpen}>
    <Popover.Content
      customAnchor={ui.picker.anchor}
      align="end"
      collisionPadding={8}
      role="dialog"
      aria-label={title}
      class={cn(COMPACT_MENU_CONTENT_CLASS, "w-72 p-0")}
      onCloseAutoFocus={returnFocus}
    >
      {#if request !== null}
        <CircleCommand {request} label={title} listClass="max-h-72" onPick={pick} />
      {/if}
    </Popover.Content>
  </Popover.Root>
{/if}
