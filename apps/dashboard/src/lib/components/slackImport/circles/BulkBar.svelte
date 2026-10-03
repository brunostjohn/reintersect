<script lang="ts">
  import type { BulkBarPlacement } from "./workbench.svelte";
  import { m } from "@reintersect/copy/messages";
  import { Button, cn } from "@reintersect/ui";
  import { Array, Option } from "effect";
  import { tick } from "svelte";
  import CircleNameForm from "./CircleNameForm.svelte";
  import { BAR_BUTTON_CLASS } from "./rowStyles";
  import { useWorkbench } from "./workbench.svelte";

  interface Props {
    placement?: BulkBarPlacement;
  }

  const { placement = "pane" }: Props = $props();

  const workbench = useWorkbench();
  const { draft, ui, actions } = workbench;

  let naming = $state(false);

  const ids = $derived(Array.fromIterable(draft.selection.selected));
  const shown = $derived(workbench.selecting && workbench.bulkBarPlacement === placement);

  const cancelNaming = () => {
    naming = false;
    void tick().then(ui.focus.toBulkBar);
  };

  const leave = (origin: HTMLElement) => {
    ui.focus.keep(origin);
    actions.leave(ids);
    draft.selection.clear();
  };

  const clear = (origin: HTMLElement) => {
    ui.focus.keep(origin);
    actions.clearSelection();
  };

  const createCircle = (name: string) => {
    const created = actions.createCircle(ids, name);

    if (Option.isNone(created)) return;

    draft.selection.clear();
    naming = false;
    ui.open({ kind: "circle", key: created.value }, true);
  };
</script>

{#if shown}
  <div
    role="toolbar"
    aria-label={m.slack_import_bulk_label()}
    class={cn(
      "flex shrink-0 flex-wrap items-center gap-x-2 gap-y-2 border-t border-border/70 px-4 py-2 sm:px-5",
      workbench.bulkBarFloats
        ? "fixed inset-x-0 bottom-0 z-40 bg-background pb-[max(0.5rem,env(safe-area-inset-bottom))]"
        : "order-last mt-auto bg-muted/40",
    )}
    {@attach ui.focus.bulkBar}
  >
    <span class="mr-1 text-[13px] font-medium tabular-nums">
      {m.slack_import_bulk_selected({ count: ids.length })}
    </span>

    {#if naming}
      <CircleNameForm onCreate={createCircle} onCancel={cancelNaming} />
    {:else}
      <Button
        variant="outline"
        size="sm"
        class={cn(BAR_BUTTON_CLASS, "bg-background")}
        aria-haspopup="dialog"
        onclick={(event) =>
          ui.picker.show(event.currentTarget, { kind: "move", ids, mode: "channels", bulk: true })}
      >
        {m.slack_import_move_to()}
      </Button>
      <Button
        variant="outline"
        size="sm"
        class={cn(BAR_BUTTON_CLASS, "bg-background")}
        onclick={(event) => leave(event.currentTarget)}
      >
        {m.slack_import_leave_in_slack()}
      </Button>
      <Button
        variant="outline"
        size="sm"
        class={cn(BAR_BUTTON_CLASS, "bg-background")}
        onclick={() => (naming = true)}
      >
        {m.slack_import_bulk_new_circle()}
      </Button>
      <Button
        variant="ghost"
        size="sm"
        class={cn(BAR_BUTTON_CLASS, "ml-auto")}
        onclick={(event) => clear(event.currentTarget)}
      >
        {m.common_actions_clear()}
      </Button>
    {/if}
  </div>
{/if}
