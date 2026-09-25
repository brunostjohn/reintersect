<script lang="ts">
  import CalendarClock from "@lucide/svelte/icons/calendar-clock";
  import { m } from "@reintersect/copy/messages";
  import { Button } from "@reintersect/ui";
  import { useOrgPermissions } from "$lib/hooks";
  import { getTrialDaysRemaining } from "$lib/trial";

  interface Props {
    trialEnd: Date | number | string;
  }

  const { trialEnd }: Props = $props();

  const orgPermissions = useOrgPermissions();
  const isAdminOrOwner = $derived(orgPermissions.hasRole(["admin", "owner"]));
  const daysRemaining = $derived(getTrialDaysRemaining(trialEnd));
</script>

{#if daysRemaining !== null}
  <div
    class="flex w-full flex-col gap-2 rounded-md border border-brand-700/30 bg-gradient-to-tr from-background to-brand-700/20 p-4 text-sm"
  >
    <div class="flex items-center gap-2">
      <CalendarClock class="size-5 shrink-0 text-brand-500" />
      <p class="font-medium leading-none">{m.sidebar_warnings_trial_title()}</p>
    </div>
    <p class="text-sm leading-relaxed text-muted-foreground">
      {m.sidebar_warnings_trial_days_left({ count: daysRemaining })}
      {#if !isAdminOrOwner}
        {m.sidebar_warnings_trial_contact_admin()}
      {/if}
    </p>
    {#if isAdminOrOwner}
      <Button
        variant="outline"
        size="sm"
        class="bg-background/50"
        href="/settings/workspace/billing/subscribe"
      >
        {m.common_actions_start_subscription()}
      </Button>
    {/if}
  </div>
{/if}
