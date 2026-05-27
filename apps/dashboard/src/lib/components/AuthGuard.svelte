<script module lang="ts">
  import type { Subscription } from "$lib/components/authQuery";
  import { getContext } from "svelte";

  export interface AuthContext {
    memberId: string;
    orgId: string;
    userId: string;
    featurebaseHash: string | undefined;
    featurebaseToken: string | undefined;
    intercomHash: string | undefined;
    intercomToken: string | undefined;
    meilisearchToken: string | undefined;
    activeSubscription: Omit<Subscription, "limits"> | undefined;
    subscriptions: Omit<Subscription, "limits">[] | undefined;
  }

  export const AUTH_CTX_KEY = "authContext";

  export const useAuthContext = () => getContext<AuthContext>(AUTH_CTX_KEY);
</script>

<script lang="ts">
  import { useDebounce, watch } from "runed";
  import { onMount, type Snippet, setContext } from "svelte";
  import { goto } from "$app/navigation";
  import { resolve } from "$app/paths";
  import { type AuthGuardRedirectReason, analytics } from "$lib/analytics";
  import { createAuthQuery } from "$lib/components/authQuery";
  import { dev } from "$lib/utils";

  interface Props {
    children: Snippet;
  }

  type AuthGuardRedirectTarget =
    | "/auth"
    | "/auth/no-subscription"
    | "/auth/pick-org"
    | "/onboarding/you";

  const { children }: Props = $props();

  const authContext = $state<AuthContext>({
    // @ts-expect-error - this is fine
    memberId: undefined,
    // @ts-expect-error - this is fine
    orgId: undefined,
    // @ts-expect-error - this is fine
    userId: undefined,
    featurebaseHash: undefined,
    intercomHash: undefined,
    intercomToken: undefined,
    meilisearchToken: undefined,
    activeSubscription: undefined,
    subscriptions: [],
  });

  setContext(AUTH_CTX_KEY, authContext);

  const queryResult = createAuthQuery();
  let lastRedirectEventKey: string | undefined;

  const assertMember = () => !!queryResult.data?.member?.id;
  const assertOrganization = () => !!queryResult.data?.session?.activeOrganizationId;
  const assertUser = () => !!queryResult.data?.user?.id;
  const assertUserCompletedOnboarding = () =>
    !!queryResult.data?.user?.firstName && !!queryResult.data?.user?.lastName;
  const assertActiveSubscription = () => !!queryResult.data?.activeSubscription;

  const redirectForGuard = (
    reason: AuthGuardRedirectReason,
    targetPath: AuthGuardRedirectTarget,
  ) => {
    const sourcePath = typeof location === "undefined" ? undefined : location.pathname;
    const redirectEventKey = `${reason}:${sourcePath ?? ""}:${targetPath}`;

    if (lastRedirectEventKey !== redirectEventKey) {
      lastRedirectEventKey = redirectEventKey;
      analytics.capture("auth_guard_redirected", {
        reason,
        source_path: sourcePath,
        target_path: targetPath,
      });
    }

    goto(resolve(targetPath));
  };

  const handleInit = () => {
    if (!assertUser()) {
      if (dev) console.warn("No user found, redirecting to auth");
      redirectForGuard("no_user", "/auth");
      return;
    }

    if (!assertUserCompletedOnboarding()) {
      if (dev) console.warn("User not completed onboarding, redirecting to onboarding");
      redirectForGuard("onboarding_incomplete", "/onboarding/you");
      return;
    }

    if (!assertMember()) {
      if (dev) console.warn("No member found, redirecting to pick org");
      redirectForGuard("no_member", "/auth/pick-org");
      return;
    }

    if (!assertOrganization()) {
      if (dev) console.warn("No organization found, redirecting to pick org");
      redirectForGuard("no_organization", "/auth/pick-org");
      return;
    }

    if (!assertActiveSubscription()) {
      if (dev) console.warn("No active subscription found, redirecting to billing");
      redirectForGuard("no_subscription", "/auth/no-subscription");
      return;
    }
  };

  const checkGuards = useDebounce(() => {
    handleInit();
  }, 300);

  const assignAuthContext = () => {
    if (queryResult.data?.member?.id && authContext.memberId !== queryResult.data?.member?.id) {
      authContext.memberId = queryResult.data?.member?.id;
    }

    if (
      queryResult.data?.session?.activeOrganizationId &&
      authContext.orgId !== queryResult.data?.session?.activeOrganizationId
    ) {
      authContext.orgId = queryResult.data?.session?.activeOrganizationId;
    }

    if (queryResult.data?.user?.id && authContext.userId !== queryResult.data?.user?.id) {
      authContext.userId = queryResult.data?.user?.id;
    }

    if (authContext.featurebaseHash !== queryResult.data?.featurebaseHash) {
      authContext.featurebaseHash = queryResult.data?.featurebaseHash;
    }

    if (authContext.featurebaseToken !== queryResult.data?.featurebaseToken) {
      authContext.featurebaseToken = queryResult.data?.featurebaseToken;
    }

    if (authContext.intercomHash !== queryResult.data?.intercomHash) {
      authContext.intercomHash = queryResult.data?.intercomHash;
    }

    if (authContext.intercomToken !== queryResult.data?.intercomToken) {
      authContext.intercomToken = queryResult.data?.intercomToken;
    }

    if (authContext.meilisearchToken !== queryResult.data?.meilisearchToken) {
      authContext.meilisearchToken = queryResult.data?.meilisearchToken;
    }

    // @ts-expect-error - this is fine
    authContext.activeSubscription = queryResult.data?.activeSubscription;
    // @ts-expect-error - this is fine
    authContext.subscriptions = queryResult.data?.subscriptions;

    checkGuards();
  };

  watch.pre(
    [
      () => queryResult.data?.member?.id,
      () => queryResult.data?.session?.activeOrganizationId,
      () => queryResult.data?.user?.id,
      () => queryResult.data?.featurebaseHash,
      () => queryResult.data?.featurebaseToken,
      () => queryResult.data?.intercomHash,
      () => queryResult.data?.intercomToken,
      () => queryResult.data?.user?.firstName,
      () => queryResult.data?.user?.lastName,
      () => queryResult.data?.meilisearchToken,
      () => queryResult.data?.activeSubscription,
      () => queryResult.data?.subscriptions,
    ],
    assignAuthContext,
  );

  onMount(() => {
    queryResult.refetch().then(() => {
      assignAuthContext();
      handleInit();
    });
  });
</script>

{#if authContext.memberId && authContext.orgId && authContext.userId}
  {@render children()}
{/if}
