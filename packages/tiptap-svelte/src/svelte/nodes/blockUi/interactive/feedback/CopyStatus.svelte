<script lang="ts">
  import type { ActionFeedbackStatus } from "@reintersect/ui/useActionFeedback";
  import { m } from "@reintersect/copy/messages";

  interface Props {
    status: ActionFeedbackStatus;
  }

  const { status }: Props = $props();
</script>

<span class="sr-only" role="status">
  {#if status === "completed"}
    {m.common_status_copied()}
  {:else if status === "failed"}
    {m.common_feedback_copy_failed_try_again()}
  {/if}
</span>
