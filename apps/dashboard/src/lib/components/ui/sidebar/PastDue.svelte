<script lang="ts">
  import { AlertTriangle } from "@reintersect/ui/icons";
  import { Button } from "@reintersect/ui";
  import { resolve } from "$app/paths";
</script>

<div
  class="bg-destructive/20 border-destructive/30 flex flex-col items-start gap-3 rounded-md border p-4 text-sm font-medium text-red-500"
>
  <AlertTriangle class="size-6 min-h-6 min-w-6" />
  <div class="flex flex-col gap-4">
    <p class="text-sm">
      We were unable to process your payment. Please update your payment method to avoid losing
      access to Reintersect.
    </p>
    <Button
      variant="outline"
      size="sm"
      class="bg-background/50"
      href={resolve("/settings/workspace/billing")}>Update Payment Method</Button
    >
  </div>
</div>
