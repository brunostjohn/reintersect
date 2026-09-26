<script lang="ts">
  import type { Snippet } from "svelte";
  import type { AuthContext } from "$lib/components/authGuard/types";
  import { onMount, setContext } from "svelte";
  import { afterNavigate, goto } from "$app/navigation";
  import { resolve } from "$app/paths";
  import { navigating, page } from "$app/state";
  import AuthCheckLoading from "$lib/components/authGuard/AuthCheckLoading.svelte";
  import { AUTH_CTX_KEY } from "$lib/components/authGuard/context";
  import {
    getAuthGuardContext,
    getOnboardingRouteDecision,
  } from "$lib/components/authGuard/decision";
  import { createAuthQuery } from "$lib/components/authQuery";
  import { provideOnboardingFlow } from "$lib/components/onboarding";
  import { useTitleOverride } from "$lib/hooks";
  import { UserPreferencesProvider } from "$lib/preferences";

  interface Props {
    children: Snippet;
  }

  const { children }: Props = $props();

  const authQuery = createAuthQuery();

  let latchedData = $state.raw<typeof authQuery.data>(undefined);

  const liveData = $derived(
    authQuery.data === undefined || authQuery.data._tag === "Nothing" ? undefined : authQuery.data,
  );
  const liveMemberId = $derived(getAuthGuardContext(liveData).memberId);
  const latchedMemberId = $derived(getAuthGuardContext(latchedData).memberId);
  const guardData = $derived(
    liveMemberId !== "" && liveMemberId !== latchedMemberId ? liveData : latchedData,
  );

  const guardContext = $derived(getAuthGuardContext(guardData));

  const latchGuardData = (data: typeof authQuery.data) => {
    if (data === undefined || data._tag === "Nothing") return;

    latchedData = data;
  };

  afterNavigate(() => {
    latchGuardData(authQuery.data);
  });

  const authContext: AuthContext = {
    get memberId() {
      return guardContext.memberId;
    },
    get orgId() {
      return guardContext.orgId;
    },
    get userId() {
      return guardContext.userId;
    },
    get featurebaseHash() {
      return guardContext.featurebaseHash;
    },
    get featurebaseToken() {
      return guardContext.featurebaseToken;
    },
    get intercomHash() {
      return guardContext.intercomHash;
    },
    get intercomToken() {
      return guardContext.intercomToken;
    },
    get meilisearchToken() {
      return guardContext.meilisearchToken;
    },
    get usesPublicEmailDomain() {
      return guardContext.usesPublicEmailDomain;
    },
    get activeSubscription() {
      return guardContext.activeSubscription;
    },
    get subscriptions() {
      return guardContext.subscriptions;
    },
  };

  setContext(AUTH_CTX_KEY, authContext);

  provideOnboardingFlow();

  let redirectChecked = $state(false);

  const getPendingInviteId = () => {
    const inviteId = localStorage.getItem("reintersect::pendingInviteId");
    const stateInviteId = page.state.inviteId;
    return inviteId ?? (typeof stateInviteId === "string" ? stateInviteId : undefined);
  };

  const routeDecision = $derived(
    getOnboardingRouteDecision(latchedData, page.url.pathname, getPendingInviteId()),
  );

  $effect(() => {
    if (!redirectChecked || navigating.to || routeDecision.status === "ready") return;

    void goto(resolve(routeDecision.targetPath), { replaceState: true });
  });

  const checkRedirect = async () => {
    try {
      const result = await authQuery.refetch();
      latchGuardData(result.data);
      const decision = getOnboardingRouteDecision(
        result.data,
        page.url.pathname,
        getPendingInviteId(),
      );
      if (decision.inviteId)
        localStorage.setItem("reintersect::pendingInviteId", decision.inviteId);

      if (decision.status === "ready") {
        redirectChecked = true;
        return;
      }

      await goto(resolve(decision.targetPath), { replaceState: true });
      if (decision.targetPath.startsWith("/onboarding/")) redirectChecked = true;
    } catch {
      await goto(resolve("/auth"));
    }
  };

  onMount(() => {
    void checkRedirect();
  });

  const titleStore = useTitleOverride();
</script>

<svelte:head> <title>{titleStore.title}</title> </svelte:head>

{#if redirectChecked && routeDecision.status === "ready"}
  <UserPreferencesProvider>
    <div class="flex h-full w-full flex-col overflow-y-auto overscroll-contain">
      {@render children()}
    </div>
  </UserPreferencesProvider>
{:else}
  <AuthCheckLoading class="min-h-full" />
{/if}
