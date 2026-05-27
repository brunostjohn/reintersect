<script lang="ts">
  import { queries } from "@reintersect/backend/zero";
  import { analytics } from "$lib/analytics";
  import PastDue from "$lib/components/ui/sidebar/warnings/PastDue.svelte";
  import TrialEnding from "$lib/components/ui/sidebar/warnings/TrialEnding.svelte";
  import ZeroClosed from "$lib/components/ui/sidebar/warnings/ZeroClosed.svelte";
  import ZeroError from "$lib/components/ui/sidebar/warnings/ZeroError.svelte";
  import ZeroOffline from "$lib/components/ui/sidebar/warnings/ZeroOffline.svelte";
  import { useZero, useZeroQuery } from "$lib/components/zero";
  import { useOrgPermissions } from "$lib/hooks";
  import {
    getTrialDaysRemaining,
    isUnsubscribedActiveTrial,
    TRIAL_ENDING_SOON_DAYS,
  } from "$lib/trial";

  const z = useZero();

  const subscriptionsQuery = useZeroQuery(() => queries.orgs.subscriptions());
  const subscription = $derived(subscriptionsQuery.current);
  const trialDaysRemaining = $derived(getTrialDaysRemaining(subscription?.trialEnd));
  const isTrialEndingSoon = $derived(
    !!subscription &&
      isUnsubscribedActiveTrial(subscription) &&
      trialDaysRemaining !== null &&
      trialDaysRemaining <= TRIAL_ENDING_SOON_DAYS,
  );
  const orgPermissions = useOrgPermissions();
  const isAdminOrOwner = $derived(orgPermissions.hasRole(["admin", "owner"]));

  const zeroReason = $derived.by(() => {
    const { connection } = z;
    if (!connection || connection.name === "connected") return undefined;
    if (typeof connection.reason === "string") return connection.reason;
    return JSON.stringify(connection.reason);
  });

  const visibleWarning = $derived.by(() => {
    if (z.closed) return "zero_closed";
    if (z.errored) return "zero_error";
    if (z.disconnected) return "zero_offline";
    if (subscriptionsQuery.current?.status === "past_due") return "past_due";
    return null;
  });

  let lastTrackedWarning: string | null = null;

  $effect(() => {
    if (!visibleWarning) {
      lastTrackedWarning = null;
      return;
    }

    if (visibleWarning === lastTrackedWarning) return;

    lastTrackedWarning = visibleWarning;

    if (visibleWarning === "zero_closed") {
      analytics.capture("zero_closed_shown", {
        connection_state: "closed",
        reason: zeroReason,
      });
      return;
    }

    if (visibleWarning === "zero_error") {
      analytics.capture("zero_error_shown", {
        connection_state: z.connection?.name === "needs-auth" ? "needs-auth" : "error",
        reason: zeroReason,
      });
      return;
    }

    if (visibleWarning === "zero_offline") {
      analytics.capture("zero_offline_shown", {
        connection_state: "disconnected",
        reason: zeroReason,
      });
      return;
    }

    analytics.capture("past_due_banner_shown", {
      is_admin_or_owner: isAdminOrOwner,
      location: "sidebar",
    });
  });
</script>

{#if z.closed}
  <ZeroClosed />
{:else if z.errored}
  <ZeroError />
{:else if z.disconnected}
  <ZeroOffline />
{:else if subscription?.status === "past_due"}
  <PastDue />
{:else if isTrialEndingSoon && subscription?.trialEnd}
  <TrialEnding trialEnd={subscription.trialEnd} />
{/if}
