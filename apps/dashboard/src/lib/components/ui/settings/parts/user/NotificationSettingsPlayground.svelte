<script module lang="ts">
  export type PushStoryState =
    | "checking"
    | "off"
    | "on"
    | "blocked"
    | "error"
    | "unsupported"
    | "desktop";
</script>

<script lang="ts">
  import type { Snippet } from "svelte";
  import { Toaster, Tooltip } from "@reintersect/ui";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import { setContext, untrack } from "svelte";
  import { COMPLETE, setStoryZero } from "$lib/components/agents/storyZero";
  import { STORY_ZERO_SESSION } from "$lib/components/zero/storyZero";
  import { PUSH_NOTIFICATIONS_CTX_KEY } from "$lib/pushNotifications/context";

  interface Props {
    push: PushStoryState;
    children: Snippet;
  }

  const { push, children }: Props = $props();

  const initial = untrack(() => push);
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });

  let subscribed = $state(initial === "on");
  let dndCallsRing = $state(true);

  const store = {
    userId: STORY_ZERO_SESSION.userId,
    subscription: null,
    hasCheckedPermission: initial !== "checking",
    get isDesktop() {
      return initial === "desktop";
    },
    get capability() {
      if (initial === "checking") return "checking";
      if (initial === "unsupported" || initial === "desktop") return "unsupported";

      return "supported";
    },
    get permission() {
      return initial === "blocked" ? "denied" : "default";
    },
    get operation() {
      return "idle";
    },
    get error() {
      return initial === "error" ? "Couldn't reach the push service" : undefined;
    },
    get isPending() {
      return false;
    },
    get isSubscribed() {
      return subscribed;
    },
    enable() {
      subscribed = true;
    },
    disable() {
      subscribed = false;
    },
    retry() {
      return undefined;
    },
    reconcile() {
      return undefined;
    },
    unregisterCurrentDevice() {
      subscribed = false;

      return Promise.resolve();
    },
  };

  setContext(PUSH_NOTIFICATIONS_CTX_KEY, store);
  setStoryZero(
    (queryName) => ({
      current:
        queryName === "people.meMember"
          ? { id: STORY_ZERO_SESSION.memberId, dndCallsRing }
          : undefined,
      details: COMPLETE,
    }),
    ({ args }) => {
      dndCallsRing = (args as { enabled: boolean }).enabled;

      return Promise.resolve();
    },
  );
</script>

<QueryClientProvider client={queryClient}>
  <Tooltip.Provider delayDuration={700}>
    <main class="min-h-screen bg-background text-foreground">{@render children()}</main>
  </Tooltip.Provider>
  <Toaster />
</QueryClientProvider>
