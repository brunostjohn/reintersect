<script lang="ts">
  import CircleCheck from "@lucide/svelte/icons/circle-check";
  import { m } from "@reintersect/copy/messages";
  import { cn } from "@reintersect/ui/utils";

  interface Props {
    title?: string;
    body?: string;
    class?: string;
  }

  const {
    title = m.notifications_lab_empty_title(),
    body = m.notifications_lab_empty_body(),
    class: className,
  }: Props = $props();
</script>

<div class={cn("flex flex-col items-center gap-1 px-6 py-12 text-center", className)}>
  <CircleCheck class="mb-2 size-5 text-muted-foreground" aria-hidden="true" />
  <p class="text-sm font-medium text-foreground">{title}</p>
  <p class="max-w-xs text-pretty text-[13px] text-muted-foreground">{body}</p>
</div>
