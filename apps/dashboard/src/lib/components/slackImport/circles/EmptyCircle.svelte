<script lang="ts">
  import type { DraftCircle } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { Button } from "@reintersect/ui";
  import { circleDisplayName } from "./circleDraftGroup";
  import { BAR_BUTTON_CLASS } from "./rowStyles";
  import { useWorkbench } from "./workbench.svelte";

  interface Props {
    circle: DraftCircle;
  }

  const { circle }: Props = $props();

  const workbench = useWorkbench();
  const { ui, actions, dnd } = workbench;

  const name = $derived(circleDisplayName(circle));
  const removable = $derived(workbench.editable && !circle.isGeneral);

  const remove = () => {
    if (actions.removeCircle(circle.key)) ui.focus.toHeading();
  };
</script>

<div class="flex min-h-0 flex-1 flex-col items-center justify-center gap-4 px-6 py-10 text-center">
  <div class="flex max-w-72 flex-col gap-1">
    <p class="text-[13px] font-medium leading-5">{m.slack_import_circle_empty_title()}</p>
    {#if workbench.editable}
      <p class="text-pretty text-[13px] leading-5 text-muted-foreground">
        {dnd.enabled
          ? m.slack_import_circle_empty_drag({ circle: name })
          : m.slack_import_circle_empty_touch({ circle: name })}
      </p>
      <p class="text-pretty text-xs leading-[1.35] text-muted-foreground">
        {m.slack_import_circle_empty_note()}
      </p>
    {/if}
  </div>

  {#if removable}
    <Button variant="outline" size="sm" class={BAR_BUTTON_CLASS} onclick={remove}>
      {m.slack_import_remove_circle()}
    </Button>
  {/if}
</div>
