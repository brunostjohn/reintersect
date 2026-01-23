<script lang="ts">
  import { AlertTriangle } from "@reintersect/ui/icons";
  import { Button } from "@reintersect/ui";
  import { resolve } from "$app/paths";
  import { useZeroQuery } from "$lib/components/zero";
  import { queries } from "@reintersect/backend/zeroSchema";

  const meMemberQuery = useZeroQuery((ctx) => queries.people.meMember({ memberId: ctx.memberId }));

  const isAdminOrOwner = $derived(
    meMemberQuery.current?.role === "admin" || meMemberQuery.current?.role === "owner"
  );
</script>

<div
  class="border-destructive/30 bg-destructive/20 flex flex-col items-start gap-3 rounded-md border p-4 text-sm font-medium text-red-500"
>
  <AlertTriangle class="size-6 min-h-6 min-w-6" />
  <div class="flex flex-col gap-4">
    <p class="text-sm">
      {#if isAdminOrOwner}
        We were unable to process your payment. Please update your payment method to avoid losing
        access to Reintersect.
      {:else}
        We were unable to process your payment. Please contact your workspace admin to update your
        payment method to avoid losing access to Reintersect.
      {/if}
    </p>
    {#if isAdminOrOwner}
      <Button
        variant="outline"
        size="sm"
        class="bg-background/50"
        href={resolve("/settings/workspace/billing")}>Update Payment Method</Button
      >
    {/if}
  </div>
</div>
