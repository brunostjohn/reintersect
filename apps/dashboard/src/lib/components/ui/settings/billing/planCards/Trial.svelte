<script lang="ts">
  import type { BillingPlanSubscription } from "$lib/trial";
  import CalendarClock from "@lucide/svelte/icons/calendar-clock";
  import Telescope from "@lucide/svelte/icons/telescope";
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
    class="dark relative overflow-hidden border-brand-700/30 light:border-0 light:shadow-lg light:ring-1 light:ring-black/10 bg-background/80 text-sm shadow-none"
  >
    <div
      class="pointer-events-none absolute inset-0 opacity-70 [background-image:radial-gradient(circle_at_center,hsl(var(--foreground)/0.14)_1px,transparent_1px),radial-gradient(circle_at_center,rgba(144,104,247,0.2)_1px,transparent_1px)] [background-position:0_0,14px_18px] [background-size:28px_28px,44px_44px]"
    ></div>

    <Card.Header class="relative">
      <Card.Title class="flex items-center gap-2">
        <Telescope class="size-5" />Cartographer Trial
      </Card.Title>
      <Card.Description class="max-w-[70%]">
        Explore the full Cartographer plan before your first paid billing cycle starts.
      </Card.Description>
    </Card.Header>

    <Card.Footer class="relative flex w-full items-end justify-between gap-4 pt-6">
      <div class="flex items-start gap-3 text-muted-foreground">
        <CalendarClock class="mt-0.5 size-5 shrink-0 text-brand-500" />
        <p class="text-sm">
          {daysRemaining === 1 ? "1 day" : `${daysRemaining} days`}
          remaining. Trial ends on
          {trialEndLabel}.
        </p>
      </div>

      {#if isAdminOrOwner}
        <Button type="button" class="ml-auto shrink-0" href="/settings/workspace/billing/subscribe">
          Start subscription
        </Button>
      {:else}
        <p class="ml-auto text-right text-sm text-primary/50">
          Ask a workspace admin to start a subscription.
        </p>
      {/if}
    </Card.Footer>
  </Card.Root>
{/if}
