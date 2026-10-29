<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { cn } from "@reintersect/ui";

  interface Props {
    storyId: string;
    onretry: (storyId: string) => void;
    ondismiss: (storyId: string) => void;
    class?: string;
  }

  const ACTION_CLASS =
    "pointer-events-auto inline-flex h-6 shrink-0 items-center rounded-md px-1.5 text-[13px] font-medium leading-none text-foreground/80 transition-colors hover:bg-muted/60 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [@media(pointer:coarse)]:h-9 [@media(pointer:coarse)]:px-2.5";

  const { storyId, onretry, ondismiss, class: className }: Props = $props();
</script>

<span
  class={cn("relative z-10 flex shrink-0 items-center gap-0.5", className)}
  data-story-compose-actions=""
>
  <button type="button" class={ACTION_CLASS} onclick={() => onretry(storyId)}>
    {m.common_actions_try_again()}
  </button>
  <button type="button" class={ACTION_CLASS} onclick={() => ondismiss(storyId)}>
    {m.common_actions_dismiss()}
  </button>
</span>
