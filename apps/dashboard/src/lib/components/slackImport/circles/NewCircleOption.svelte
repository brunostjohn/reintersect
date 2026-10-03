<script lang="ts">
  import Plus from "@lucide/svelte/icons/plus";
  import { m } from "@reintersect/copy/messages";

  interface Props {
    id: string;
    active: boolean;
    onStart: () => void;
  }

  const { id, active, onStart }: Props = $props();
</script>

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_interactive_supports_focus -->
<!-- biome-ignore lint/a11y/useKeyWithClickEvents: the listbox owns keyboard navigation -->
<!-- biome-ignore lint/a11y/useFocusableInteractive: options are reached through aria-activedescendant -->
<div
  {id}
  role="option"
  aria-selected="false"
  data-active={active}
  class="flex h-9 cursor-default select-none items-center gap-2.5 rounded-md px-2 text-[13px] leading-4 text-muted-foreground transition-colors hover:bg-muted/50 hover:text-foreground group-focus-visible/nav:data-[active=true]:ring-2 group-focus-visible/nav:data-[active=true]:ring-inset group-focus-visible/nav:data-[active=true]:ring-ring"
  onclick={onStart}
>
  <span class="flex w-6 shrink-0 justify-center">
    <Plus class="size-4" aria-hidden="true" />
  </span>
  <span class="min-w-0 flex-1 truncate">{m.slack_import_new_circle()}</span>
</div>
