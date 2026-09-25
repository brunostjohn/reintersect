<script lang="ts">
  import AlertTriangle from "@lucide/svelte/icons/alert-triangle";
  import { m } from "@reintersect/copy/messages";
  import { Button } from "@reintersect/ui";
  import { resolve } from "$app/paths";
  import { useOrgPermissions } from "$lib/hooks";

  const orgPermissions = useOrgPermissions();
  const isAdminOrOwner = $derived(orgPermissions.hasRole(["admin", "owner"]));
</script>

<div
  class="flex flex-col gap-2 rounded-md border border-destructive/30 bg-gradient-to-tr from-background to-destructive/20 p-4 text-sm"
>
  <div class="flex items-center gap-2">
    <AlertTriangle class="size-5 shrink-0 text-destructive" />
    <p class="font-medium leading-none">{m.sidebar_warnings_past_due_title()}</p>
  </div>
  <p class="text-sm leading-relaxed text-muted-foreground">
    {#if isAdminOrOwner}
      {m.common_feedback_payment_failed_notice()}
    {:else}
      {m.sidebar_warnings_past_due_member()}
    {/if}
  </p>
  {#if isAdminOrOwner}
    <Button
      variant="outline"
      size="sm"
      class="bg-background/50"
      href={resolve("/settings/workspace/billing")}
    >
      {m.sidebar_warnings_past_due_update_payment()}
    </Button>
  {/if}
</div>
