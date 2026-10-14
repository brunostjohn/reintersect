<script lang="ts">
  import type { BillingPlanSubscription } from "$lib/trial";
  import CalendarClock from "@lucide/svelte/icons/calendar-clock";
  import Telescope from "@lucide/svelte/icons/telescope";
  import { m } from "@reintersect/copy/messages";
  import { Button, Card } from "@reintersect/ui";
  import { useOrgPermissions } from "$lib/hooks";
  import { getTrialDaysRemaining } from "$lib/trial";

  interface Props {
    sub: BillingPlanSubscription;
  }

  const { sub }: Props = $props();

  const orgPermissions = useOrgPermissions();
  const isAdminOrOwner = $derived(orgPermissions.hasRole(["admin", "owner"]));
  const trialEnd = $derived(sub?.trialEnd ? new Date(sub.trialEnd) : null);
  const daysRemaining = $derived(getTrialDaysRemaining(sub?.trialEnd));
  const trialEndLabel = $derived(trialEnd?.toLocaleDateString());
</script>

{#if sub?.status === "trialing" && trialEndLabel && daysRemaining !== null}
  <Card.Root
    class="dark relative overflow-hidden rounded-xl border-brand-700/30 light:border-0 light:shadow-lg light:ring-1 light:ring-black/10 bg-background/80 text-sm shadow-none"
  >
    <div
      class="pointer-events-none absolute inset-0 opacity-70 [background-image:radial-gradient(circle_at_center,hsl(var(--foreground)/0.14)_1px,transparent_1px),radial-gradient(circle_at_center,rgba(144,104,247,0.2)_1px,transparent_1px)] [background-position:0_0,14px_18px] [background-size:28px_28px,44px_44px]"
    ></div>

    <Card.Header class="relative">
      <Card.Title class="flex items-center gap-2">
        <Telescope class="size-5" />{m.billing_plan_trial_title()}
      </Card.Title>
      <Card.Description class="@md/plan:max-w-[70%]">
        {m.billing_plan_trial_description()}
      </Card.Description>
    </Card.Header>

    <Card.Footer
      class="relative flex w-full flex-col items-start gap-4 pt-6 @md/plan:flex-row @md/plan:items-end @md/plan:justify-between"
    >
      <div class="flex items-start gap-3 text-muted-foreground">
        <CalendarClock class="mt-0.5 size-5 shrink-0 text-brand-500" />
        <p class="text-sm">
          {m.billing_plan_trial_days_remaining({
            count: daysRemaining,
            trialEndDate: trialEndLabel,
          })}
        </p>
      </div>

      {#if isAdminOrOwner}
        <Button
          type="button"
          class="shrink-0 @md/plan:ml-auto"
          href="/settings/workspace/billing/subscribe"
        >
          {m.common_actions_start_subscription()}
        </Button>
      {:else}
        <p class="text-sm text-primary/50 @md/plan:ml-auto @md/plan:text-right">
          {m.billing_plan_trial_ask_admin()}
        </p>
      {/if}
    </Card.Footer>
  </Card.Root>
{/if}
