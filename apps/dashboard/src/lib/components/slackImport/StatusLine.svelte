<script module lang="ts">
  import { m } from "@reintersect/copy/messages";

  export type LineStatus = "done" | "pending" | "todo" | "skipped";

  const STATUS_LABELS: Record<LineStatus, string> = {
    done: m.slack_import_handoff_status_done(),
    pending: m.slack_import_handoff_status_pending(),
    todo: m.slack_import_handoff_status_todo(),
    skipped: m.common_status_skipped(),
  };
</script>

<script lang="ts">
  import type { Snippet } from "svelte";
  import CircleCheck from "@lucide/svelte/icons/circle-check";
  import CircleDashed from "@lucide/svelte/icons/circle-dashed";
  import CircleMinus from "@lucide/svelte/icons/circle-minus";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";

  interface Props {
    status: LineStatus;
    children: Snippet;
  }

  const { status, children }: Props = $props();
</script>

<li
  class={[
    "flex items-start gap-2",
    status === "skipped" ? "text-muted-foreground" : "text-foreground",
  ]}
  data-status={status}
>
  {#if status === "done"}
    <CircleCheck
      class="mt-0.5 size-4 shrink-0 text-green-600 dark:text-green-400"
      aria-hidden="true"
    />
  {:else if status === "pending"}
    <LoaderCircle
      class="mt-0.5 size-4 shrink-0 animate-spin text-muted-foreground motion-reduce:animate-none"
      aria-hidden="true"
    />
  {:else if status === "todo"}
    <CircleDashed class="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
  {:else}
    <CircleMinus class="mt-0.5 size-4 shrink-0 text-muted-foreground/60" aria-hidden="true" />
  {/if}
  <span class="min-w-0 text-pretty">
    <span class="sr-only">{STATUS_LABELS[status]}, </span>{@render children()}
  </span>
</li>
