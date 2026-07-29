<script lang="ts">
  import AlertTriangle from "@lucide/svelte/icons/alert-triangle";
</script>

<div
  class="flex items-center gap-3 rounded-md border border-destructive/30 bg-destructive/20 p-4 text-sm font-medium"
>
  <AlertTriangle class="shrink-0 text-destructive" />
  <div class="flex flex-col gap-4">
    <p>
      We were unable to process your payment. Please update your payment method to avoid losing
      access to Reintersect.
    </p>
  </div>
</div>
