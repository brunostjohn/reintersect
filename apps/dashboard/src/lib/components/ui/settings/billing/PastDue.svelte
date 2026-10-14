<script lang="ts">
  import TriangleAlert from "@lucide/svelte/icons/triangle-alert";
  import { m } from "@reintersect/copy/messages";
</script>

<div
  class="flex items-start gap-3.5 rounded-xl border border-destructive/30 bg-destructive/5 px-4 py-4 @sm:px-5"
>
  <TriangleAlert class="mt-0.5 size-4 shrink-0 text-destructive" aria-hidden="true" />
  <p class="min-w-0 flex-1 text-pretty text-sm font-medium">
    {m.common_feedback_payment_failed_notice()}
  </p>
</div>
