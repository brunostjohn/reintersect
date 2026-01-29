<script module lang="ts">
  import { getContext } from "svelte";
  import type { Subscription } from "./authQuery";

  export interface AuthContext {
    memberId: string;
    orgId: string;
    userId: string;
    featurebaseHash: string | undefined;
    featurebaseToken: string | undefined;
    intercomHash: string | undefined;
    intercomToken: string | undefined;
    meilisearchToken: string | undefined;
    activeSubscription: Subscription | undefined;
    subscriptions: Subscription[] | undefined;
  }

  export const AUTH_CTX_KEY = "authContext";

  export const useAuthContext = () => getContext<AuthContext>(AUTH_CTX_KEY);
</script>

<script lang="ts">
  import { onMount, setContext, type Snippet } from "svelte";
  import { goto } from "$app/navigation";
  import { resolve } from "$app/paths";
  import { watch } from "runed";
  import { dev } from "$lib/utils";
  import { createAuthQuery } from "./authQuery";

  interface Props {
    children: Snippet;
  }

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

  const assertMember = () => !!queryResult.data?.member?.id;
  // @ts-expect-error - this exists
  const assertOrganization = () => !!queryResult.data?.session?.activeOrganizationId;
  const assertUser = () => !!queryResult.data?.user?.id;
  const assertUserCompletedOnboarding = () =>
    // @ts-expect-error - this exists
    !!queryResult.data?.user?.firstName && !!queryResult.data?.user?.lastName;
  // const assertActiveSubscription = () => !!queryResult.data?.activeSubscription;

  const assignAuthContext = () => {
    if (authContext.memberId !== queryResult.data?.member?.id) {
      // @ts-expect-error - this is fine
      authContext.memberId = queryResult.data?.member?.id;
    }

    // @ts-expect-error - this is fine
    if (authContext.orgId !== queryResult.data?.session?.activeOrganizationId) {
      // @ts-expect-error - this is fine
      authContext.orgId = queryResult.data?.session?.activeOrganizationId;
    }

    if (authContext.userId !== queryResult.data?.user?.id) {
      // @ts-expect-error - this is fine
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

    if (authContext.activeSubscription !== queryResult.data?.activeSubscription) {
      authContext.activeSubscription = queryResult.data?.activeSubscription;
    }

    if (authContext.subscriptions !== queryResult.data?.subscriptions) {
      authContext.subscriptions = queryResult.data?.subscriptions;
    }
  };

  const handleInit = () => {
    if (!assertUser()) {
      if (dev) console.warn("No user found, redirecting to auth");
      goto(resolve("/auth"));
      return;
    }

    if (!assertMember()) {
      if (dev) console.warn("No member found, redirecting to pick org");
      goto(resolve("/auth/pick-org"));
      return;
    }

    if (!assertOrganization()) {
      if (dev) console.warn("No organization found, redirecting to pick org");
      goto(resolve("/auth/pick-org"));
      return;
    }

    if (!assertUserCompletedOnboarding()) {
      if (dev) console.warn("User not completed onboarding, redirecting to onboarding");
      goto(resolve("/onboarding"));
      return;
    }

    // if (!assertActiveSubscription()) {
    //   if (dev) console.warn("No active subscription found, redirecting to billing");
    //   goto(resolve("/auth/no-subscription"));
    //   return;
    // }
  };

  watch.pre(
    [
      () => queryResult.data?.member?.id,
      // @ts-expect-error - this exists
      () => queryResult.data?.session?.activeOrganizationId,
      () => queryResult.data?.user?.id,
      () => queryResult.data?.featurebaseHash,
      () => queryResult.data?.featurebaseToken,
      () => queryResult.data?.intercomHash,
      () => queryResult.data?.intercomToken,
      // @ts-expect-error - this exists
      () => queryResult.data?.user?.firstName,
      // @ts-expect-error - this exists
      () => queryResult.data?.user?.lastName,
      () => queryResult.data?.meilisearchToken,
      () => queryResult.data?.activeSubscription,
      () => queryResult.data?.subscriptions,
    ],
    assignAuthContext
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
