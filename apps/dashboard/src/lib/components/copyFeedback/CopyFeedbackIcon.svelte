<script module lang="ts">
  import type { ActionFeedbackStatus } from "@reintersect/ui";
  import type { IconInput } from "morphicons/svelte";
  import { Check, Copy, LoaderCircle, X } from "lucide";

  const ICONS = {
    idle: Copy,
    running: LoaderCircle,
    completed: Check,
    failed: X,
  } satisfies Record<ActionFeedbackStatus, IconInput>;
</script>

<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { cn } from "@reintersect/ui/utils";
  import { MorphIcon } from "morphicons/svelte";

  interface Props {
    status: ActionFeedbackStatus;
    tone?: "status" | "inherit";
    class?: string;
  }

  const { status, tone = "status", class: className }: Props = $props();

  const announcement = $derived.by(() => {
    if (status === "completed") return m.common_status_copied();
    if (status === "failed") return m.common_feedback_copy_failed_try_again();

    return "";
  });
</script>

<MorphIcon
  icon={ICONS[status]}
  spring="snappy"
  reducedMotion="user"
  class={cn(
    "h-4 w-4 transition-colors",
    status === "running" && "animate-spin",
    tone === "status" && status === "completed" && "text-green-600 dark:text-green-400",
    tone === "status" && status === "failed" && "text-destructive",
    className,
  )}
/>
<span class="sr-only" aria-live="polite">{announcement}</span>
