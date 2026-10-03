<script lang="ts">
  import type ArrowRightLeft from "@lucide/svelte/icons/arrow-right-left";
  import type { PickerRequest } from "./workbenchState.svelte";
  import { DropdownContextMenu, useIsPhone } from "@reintersect/ui";
  import { onDestroy } from "svelte";
  import CircleCommand from "./CircleCommand.svelte";
  import { MENU_PICKER_CLASS, MENU_PICKER_LIST_CLASS } from "./rowStyles";
  import { useWorkbench } from "./workbench.svelte";

  interface Props {
    request: PickerRequest;
    label: string;
    icon: typeof ArrowRightLeft;
  }

  const { request, label, icon: Icon }: Props = $props();

  const workbench = useWorkbench();
  const { ui, actions } = workbench;
  const isPhone = useIsPhone();

  const outcome = { picked: false };

  const title = $derived(actions.pickerTitle(request));

  const pick = (key: string) => {
    outcome.picked = true;
    ui.menu.close();
    workbench.pick(request, key);
  };

  onDestroy(() => {
    if (outcome.picked) ui.menu.restoreFocus();
  });
</script>

<DropdownContextMenu.Sub mobileTitle={title}>
  <DropdownContextMenu.SubTrigger>
    <Icon class="mr-2" aria-hidden="true" />
    <span>{label}</span>
  </DropdownContextMenu.SubTrigger>
  <DropdownContextMenu.SubContent class={MENU_PICKER_CLASS}>
    <CircleCommand
      {request}
      label={title}
      listClass={MENU_PICKER_LIST_CLASS}
      inMenu
      autofocus={!isPhone.current}
      onPick={pick}
    />
  </DropdownContextMenu.SubContent>
</DropdownContextMenu.Sub>
