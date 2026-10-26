<script lang="ts">
  import Check from "@lucide/svelte/icons/check";
  import { m } from "@reintersect/copy/messages";
  import { Button } from "@reintersect/ui";
  import { settle } from "./activityMotion";

  interface Props {
    label: string;
    title: string;
    onundo: () => void;
  }

  const { label, title, onundo }: Props = $props();
</script>

<div
  class="flex min-h-10 shrink-0 items-center gap-2 border-t border-border/70 ps-3.5 pe-1.5 text-xs text-muted-foreground"
  role="status"
  in:settle
>
  <Check class="size-3.5 shrink-0" aria-hidden="true" />
  <span class="min-w-0 flex-1 py-1.5 text-pretty">
    {label}
    {#if title}
      <span aria-hidden="true">·</span>
      <span class="text-foreground/80">{title}</span>
    {/if}
  </span>
  <Button variant="ghost" size="sm" class="h-7 rounded-full px-2.5 text-[13px]" onclick={onundo}>
    {m.common_actions_undo()}
  </Button>
</div>
