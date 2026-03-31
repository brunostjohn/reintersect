<script lang="ts">
  import AlertTriangle from "@lucide/svelte/icons/alert-triangle";
  import { queries } from "@reintersect/backend/zero";
  import { Button } from "@reintersect/ui";
  import { resolve } from "$app/paths";
  import { useZeroQuery } from "$lib/components/zero";

  const meMemberQuery = useZeroQuery(() => queries.people.meMember());

  const isAdminOrOwner = $derived(
    meMemberQuery.current?.role === "admin" || meMemberQuery.current?.role === "owner",
  );
</script>

<div
  class="flex flex-col gap-2 rounded-md border border-destructive/30 bg-gradient-to-tr from-background to-destructive/20 p-4 text-sm text-red-500"
>
  <div class="flex items-center gap-2">
    <AlertTriangle class="size-5 shrink-0 text-red-500" />
    <p class="font-medium leading-none">Past due</p>
  </div>
  <p class="text-sm leading-relaxed text-red-500/90">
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
      href={resolve("/settings/workspace/billing")}
    >
      Update Payment Method
    </Button>
  {/if}
</div>
