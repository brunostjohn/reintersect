<script lang="ts">
  import type { Snippet } from "svelte";
  import type { AuthContext } from "$lib/components/authGuard/types";
  import { setContext } from "svelte";
  import { goto } from "$app/navigation";
  import { resolve } from "$app/paths";
  import { analytics } from "$lib/analytics";
  import { returnPathSearch } from "$lib/components/auth/returnPath";
  import { AUTH_CTX_KEY } from "$lib/components/authGuard/context";
  import { getAuthGuardModel } from "$lib/components/authGuard/decision";
  import { createAuthQuery } from "$lib/components/authQuery";
  import AppStartupScreen from "$lib/components/startup/AppStartupScreen.svelte";

  interface Props {
    children: Snippet;
  }

  const { children }: Props = $props();

  const queryResult = createAuthQuery();
  let lastRedirectKey: string | undefined;

  const authModel = $derived(getAuthGuardModel(queryResult.data, queryResult.isPending));
  const authContext: AuthContext = {
    get memberId() {
      return authModel.context.memberId;
    },
    get orgId() {
      return authModel.context.orgId;
    },
    get userId() {
      return authModel.context.userId;
    },
    get featurebaseHash() {
      return authModel.context.featurebaseHash;
    },
    get featurebaseToken() {
      return authModel.context.featurebaseToken;
    },
    get intercomHash() {
      return authModel.context.intercomHash;
    },
    get intercomToken() {
      return authModel.context.intercomToken;
    },
    get meilisearchToken() {
      return authModel.context.meilisearchToken;
    },
    get usesPublicEmailDomain() {
      return authModel.context.usesPublicEmailDomain;
    },
    get activeSubscription() {
      return authModel.context.activeSubscription;
    },
    get subscriptions() {
      return authModel.context.subscriptions;
    },
  };

  setContext(AUTH_CTX_KEY, authContext);

  const redirectForGuard = (
    decision: Extract<typeof authModel.decision, { status: "redirect" }>,
  ) => {
    const sourcePath = typeof location === "undefined" ? undefined : location.pathname;
    const redirectKey = `${decision.reason}:${sourcePath ?? ""}:${decision.targetPath}`;

    if (lastRedirectKey === redirectKey) return;

    lastRedirectKey = redirectKey;
    analytics.capture("auth_guard_redirected", {
      reason: decision.reason,
      target_route: decision.targetPath,
    });

    const returnTo =
      decision.targetPath === "/auth" && sourcePath !== undefined
        ? returnPathSearch(`${sourcePath}${location.search}`)
        : "";

    void goto(`${resolve(decision.targetPath)}${returnTo}`);
  };

  $effect(() => {
    if (authModel.decision.status !== "redirect") return;
    redirectForGuard(authModel.decision);
  });
</script>

{#if authModel.decision.status === "ready"}
  {#key `${authContext.orgId}:${authContext.memberId}`}
    {@render children()}
  {/key}
{:else}
  <AppStartupScreen pending />
{/if}
