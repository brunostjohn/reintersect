<script module lang="ts">
  export type BillingStoryPlan =
    | "trial"
    | "monthly"
    | "annual"
    | "cancelling"
    | "past_due"
    | "partner";

  export type BillingStoryStatus = "loaded" | "loading" | "error";
</script>

<script lang="ts">
  import type { Snippet } from "svelte";
  import { Toaster } from "@reintersect/ui";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import { Duration } from "effect";
  import { setContext, untrack } from "svelte";
  import { COMPLETE, ERRORED, setStoryZero, UNKNOWN } from "$lib/components/agents/storyZero";
  import { AUTH_CTX_KEY } from "$lib/components/authGuard/context";
  import { STORY_ZERO_SESSION } from "$lib/components/zero/storyZero";

  interface Props {
    plan: BillingStoryPlan;
    status?: BillingStoryStatus;
    children: Snippet;
  }

  const { plan, status = "loaded", children }: Props = $props();

  const TRIAL_LEFT = Duration.toMillis(Duration.days(12));
  const PERIOD_LEFT = Duration.toMillis(Duration.days(18));
  const ANNUAL_PERIOD_LEFT = Duration.toMillis(Duration.days(212));

  const subscriptionFor = (storyPlan: BillingStoryPlan) => {
    const now = Date.now();
    const base = {
      id: `sub-${storyPlan}`,
      referenceId: STORY_ZERO_SESSION.orgId,
      plan: "cartographer",
    };

    if (storyPlan === "trial") {
      return {
        ...base,
        status: "trialing",
        trialEnd: new Date(now + TRIAL_LEFT),
        stripeSubscriptionId: null,
      };
    }
    if (storyPlan === "partner") {
      return { ...base, plan: "cartographer_partner", status: "active" };
    }
    if (storyPlan === "annual") {
      return {
        ...base,
        status: "active",
        billingInterval: "year",
        periodEnd: new Date(now + ANNUAL_PERIOD_LEFT),
        stripeSubscriptionId: "sub_story_annual",
      };
    }

    return {
      ...base,
      status: storyPlan === "past_due" ? "past_due" : "active",
      billingInterval: "month",
      periodEnd: new Date(now + PERIOD_LEFT),
      cancelAt: storyPlan === "cancelling" ? new Date(now + PERIOD_LEFT) : null,
      stripeSubscriptionId: "sub_story_monthly",
    };
  };

  const activeSubscription = untrack(() => subscriptionFor(plan));

  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });

  setContext(AUTH_CTX_KEY, {
    ...STORY_ZERO_SESSION,
    featurebaseHash: undefined,
    featurebaseToken: undefined,
    intercomHash: undefined,
    intercomToken: undefined,
    meilisearchToken: undefined,
    usesPublicEmailDomain: false,
    activeSubscription,
    subscriptions: [activeSubscription],
  });

  setStoryZero((queryName) => {
    if (queryName === "people.meMember") {
      return { current: { id: STORY_ZERO_SESSION.memberId, role: "owner" }, details: COMPLETE };
    }
    if (queryName !== "orgs.subscriptions") return { current: undefined, details: COMPLETE };
    if (status === "loading") return { current: undefined, details: UNKNOWN };
    if (status === "error") return { current: undefined, details: ERRORED };

    return { current: activeSubscription, details: COMPLETE };
  });
</script>

<QueryClientProvider client={queryClient}>
  <main class="min-h-screen bg-background text-foreground">{@render children()}</main>
  <Toaster />
</QueryClientProvider>
