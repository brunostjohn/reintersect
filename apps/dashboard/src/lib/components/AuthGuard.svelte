<script module lang="ts">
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
  }

  export const AUTH_CTX_KEY = "authContext";

  export const useAuthContext = () => getContext<AuthContext>(AUTH_CTX_KEY);
</script>

<script lang="ts">
  import { onMount, setContext, type Snippet } from "svelte";
  import { fromStore } from "svelte/store";
  import { goto } from "$app/navigation";
  import { resolve } from "$app/paths";
  import { watch } from "runed";
  import { dev } from "$app/environment";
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
  });

  setContext(AUTH_CTX_KEY, authContext);

  const store_queryResult = createAuthQuery();

  const queryResult = fromStore(store_queryResult);

  const assertMember = () => !!queryResult.current.data?.member?.id;
  // @ts-expect-error - this exists
  const assertOrganization = () => !!queryResult.current.data?.session?.activeOrganizationId;
  const assertUser = () => !!queryResult.current.data?.user?.id;
  const assertUserCompletedOnboarding = () =>
    // @ts-expect-error - this exists
    !!queryResult.current.data?.user?.firstName && !!queryResult.current.data?.user?.lastName;

  const assignAuthContext = () => {
    if (authContext.memberId !== queryResult.current.data?.member?.id) {
      // @ts-expect-error - this is fine
      authContext.memberId = queryResult.current.data?.member?.id;
    }

    // @ts-expect-error - this is fine
    if (authContext.orgId !== queryResult.current.data?.session?.activeOrganizationId) {
      // @ts-expect-error - this is fine
      authContext.orgId = queryResult.current.data?.session?.activeOrganizationId;
    }

    if (authContext.userId !== queryResult.current.data?.user?.id) {
      // @ts-expect-error - this is fine
      authContext.userId = queryResult.current.data?.user?.id;
    }

    if (authContext.featurebaseHash !== queryResult.current.data?.featurebaseHash) {
      authContext.featurebaseHash = queryResult.current.data?.featurebaseHash;
    }

    if (authContext.featurebaseToken !== queryResult.current.data?.featurebaseToken) {
      authContext.featurebaseToken = queryResult.current.data?.featurebaseToken;
    }

    if (authContext.intercomHash !== queryResult.current.data?.intercomHash) {
      authContext.intercomHash = queryResult.current.data?.intercomHash;
    }

    if (authContext.intercomToken !== queryResult.current.data?.intercomToken) {
      authContext.intercomToken = queryResult.current.data?.intercomToken;
    }

    if (authContext.meilisearchToken !== queryResult.current.data?.meilisearchToken) {
      authContext.meilisearchToken = queryResult.current.data?.meilisearchToken;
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
  };

  watch.pre(
    [
      () => queryResult.current.data?.member?.id,
      // @ts-expect-error - this exists
      () => queryResult.current.data?.session?.activeOrganizationId,
      () => queryResult.current.data?.user?.id,
      () => queryResult.current.data?.featurebaseHash,
      () => queryResult.current.data?.featurebaseToken,
      () => queryResult.current.data?.intercomHash,
      () => queryResult.current.data?.intercomToken,
      // @ts-expect-error - this exists
      () => queryResult.current.data?.user?.firstName,
      // @ts-expect-error - this exists
      () => queryResult.current.data?.user?.lastName,
      () => queryResult.current.data?.meilisearchToken,
    ],
    assignAuthContext
  );

  onMount(() => {
    queryResult.current.refetch().then(() => {
      assignAuthContext();
      handleInit();
    });
  });
</script>

{#if authContext.memberId && authContext.orgId && authContext.userId}
  {@render children()}
{/if}
