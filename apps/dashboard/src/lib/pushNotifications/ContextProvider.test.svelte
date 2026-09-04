<script lang="ts">
  import type { QueryClient } from "@tanstack/svelte-query";
  import type { AuthContext } from "$lib/components/authGuard/types";
  import type { PushNotificationsStore } from "$lib/pushNotifications/store.svelte";
  import { QueryClientProvider } from "@tanstack/svelte-query";
  import { setContext } from "svelte";
  import { AUTH_CTX_KEY } from "$lib/components/authGuard/context";
  import ContextConsumer from "$lib/pushNotifications/ContextConsumer.test.svelte";
  import PushNotificationsProvider from "$lib/pushNotifications/PushNotificationsProvider.svelte";

  interface Props {
    authContext: AuthContext;
    queryClient: QueryClient;
    reportFirst: (store: PushNotificationsStore) => void;
    reportProvider: (store: PushNotificationsStore) => void;
    reportSecond: (store: PushNotificationsStore) => void;
  }

  const { authContext, queryClient, reportFirst, reportProvider, reportSecond }: Props = $props();

  const reactiveAuthContext: AuthContext = {
    get memberId() {
      return authContext.memberId;
    },
    get orgId() {
      return authContext.orgId;
    },
    get userId() {
      return authContext.userId;
    },
    get featurebaseHash() {
      return authContext.featurebaseHash;
    },
    get featurebaseToken() {
      return authContext.featurebaseToken;
    },
    get intercomHash() {
      return authContext.intercomHash;
    },
    get intercomToken() {
      return authContext.intercomToken;
    },
    get meilisearchToken() {
      return authContext.meilisearchToken;
    },
    get usesPublicEmailDomain() {
      return authContext.usesPublicEmailDomain;
    },
    get activeSubscription() {
      return authContext.activeSubscription;
    },
    get subscriptions() {
      return authContext.subscriptions;
    },
  };

  setContext(AUTH_CTX_KEY, reactiveAuthContext);
</script>

<QueryClientProvider client={queryClient}>
  <PushNotificationsProvider>
    <ContextConsumer report={reportProvider} />
    <ContextConsumer report={reportFirst} />
    <ContextConsumer report={reportSecond} />
  </PushNotificationsProvider>
</QueryClientProvider>
