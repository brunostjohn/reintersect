<script lang="ts">
  import type { ReferenceEditAction } from "./types";
  import { m } from "@reintersect/copy/messages";

  interface Props {
    onAction: (action: ReferenceEditAction) => void;
  }

  const { onAction }: Props = $props();

  const actions: ReadonlyArray<{ readonly action: ReferenceEditAction; readonly label: string }> = [
    { action: "block", label: m.editor_references_show_as_block() },
    { action: "link", label: m.editor_references_show_as_link() },
    { action: "copy", label: m.common_actions_copy_link() },
    { action: "remove", label: m.common_actions_remove() },
  ];
</script>

<fieldset
  aria-label={m.editor_references_chip_actions_label()}
  class="m-0 flex min-w-0 flex-wrap items-center gap-1 border-0 border-t border-card-foreground/10 px-2.5 py-1.5"
>
  {#each actions as { action, label } (action)}
    <button
      type="button"
      data-action={action}
      class="inline-flex h-8 items-center rounded-md px-2 text-[13px] text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground focus-visible:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60 [@media(pointer:coarse)]:h-11"
      onclick={() => onAction(action)}
    >
      {label}
    </button>
  {/each}
</fieldset>
