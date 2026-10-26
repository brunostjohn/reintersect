<script module lang="ts">
  export type ActivityPaneStateTone = "neutral" | "done";
</script>

<script lang="ts">
  import type Inbox from "@lucide/svelte/icons/inbox";
  import type { Snippet } from "svelte";
  import { cn } from "@reintersect/ui";
  import { settle } from "./activityMotion";

  interface Props {
    icon: typeof Inbox;
    title: string;
    body?: string | null;
    size?: "pane" | "section";
    tone?: ActivityPaneStateTone;
    role?: "status" | "alert";
    action?: Snippet;
    class?: string;
    [dataAttribute: `data-${string}`]: string | undefined;
  }

  const {
    icon: Icon,
    title,
    body = null,
    size = "pane",
    tone = "neutral",
    role = "status",
    action,
    class: className,
    ...rest
  }: Props = $props();

  const pane = $derived(size === "pane");
</script>

<div
  {...rest}
  class={cn(
    "flex flex-col items-center justify-center text-center",
    pane ? "m-auto w-full gap-1.5 px-6 py-12" : "gap-1 rounded-lg px-4 py-6",
    className,
  )}
  {role}
  data-activity-pane-state={size}
  in:settle
>
  <span
    class={cn(
      "flex shrink-0 items-center justify-center rounded-2xl",
      pane ? "mb-2.5 size-12" : "mb-1.5 size-9 rounded-xl",
      tone === "done"
        ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
        : "bg-muted text-muted-foreground",
    )}
    aria-hidden="true"
  >
    <Icon class={pane ? "size-5" : "size-4"} aria-hidden="true" />
  </span>
  <p
    class={cn(
      "text-balance font-medium text-foreground",
      pane ? "text-sm leading-5" : "text-[13px] leading-5",
    )}
    data-pane-state-title=""
  >
    {title}
  </p>
  {#if body}
    <p
      class="max-w-xs text-pretty text-[13px] leading-5 text-muted-foreground"
      data-pane-state-body=""
    >
      {body}
    </p>
  {/if}
  {#if action}
    <div class="mt-3 flex items-center gap-2" data-pane-state-action="">
      {@render action()}
    </div>
  {/if}
</div>
