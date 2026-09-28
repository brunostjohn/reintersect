<script lang="ts">
  import type { ZeroMutationErrorReporter } from "@reintersect/zero-svelte";
  import type { Snippet } from "svelte";
  import type { AuthContext } from "$lib/components/authGuard/types";
  import type { FlowWorld } from "$lib/story/fakeBackend";
  import { setCustomEmojiAdapter } from "@reintersect/tiptap-svelte";
  import { setIsPhoneContext, Toaster } from "@reintersect/ui";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import { onDestroy, setContext, untrack } from "svelte";
  import { toast } from "svelte-sonner";
  import { setStoryZero } from "$lib/components/agents/storyZero";
  import { AUTH_CTX_KEY } from "$lib/components/authGuard/context";
  import { makeStoryCustomEmojiAdapter } from "$lib/customEmoji";
  import { installFakeBackend } from "$lib/story/fakeBackend";

  interface Props {
    world: FlowWorld;
    onNavigate?: (path: string) => boolean;
    toaster?: boolean;
    children: Snippet;
  }

  const { world, onNavigate, toaster = true, children }: Props = $props();

  const storyWorld = untrack(() => world);
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const uninstall = installFakeBackend(storyWorld.backend);

  const authContext: AuthContext = {
    get memberId() {
      return storyWorld.onboarding.memberId;
    },
    get orgId() {
      return storyWorld.onboarding.org?.id ?? "";
    },
    get userId() {
      return storyWorld.onboarding.user.id;
    },
    featurebaseHash: undefined,
    featurebaseToken: undefined,
    intercomHash: undefined,
    intercomToken: undefined,
    meilisearchToken: undefined,
    usesPublicEmailDomain: false,
    activeSubscription: undefined,
    subscriptions: [],
  };

  setContext(AUTH_CTX_KEY, authContext);
  setContext<ZeroMutationErrorReporter>(Symbol.for("zero-mutation-reporter"), () => undefined);
  setIsPhoneContext();
  setCustomEmojiAdapter(makeStoryCustomEmojiAdapter());
  setStoryZero(storyWorld.viewFor, storyWorld.mutate);

  onDestroy(() => {
    uninstall();
    storyWorld.destroy();
    queryClient.clear();
  });

  $effect(() => {
    const notice = storyWorld.toast;
    if (notice) untrack(() => toast.info(notice.message));
  });

  const guardLinks = (event: MouseEvent) => {
    const anchor = event.target instanceof Element ? event.target.closest("a[href]") : null;
    if (!(anchor instanceof HTMLAnchorElement)) return;

    const url = new URL(anchor.href, location.href);
    const path = `${url.pathname}${url.search}`;

    event.preventDefault();
    if (url.origin === location.origin && onNavigate?.(path)) return;

    storyWorld.notify(`Would open ${url.origin === location.origin ? path : url.href}`);
  };
</script>

<QueryClientProvider client={queryClient}>
  <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
  <div class="contents" onclickcapture={guardLinks}>{@render children()}</div>
</QueryClientProvider>

{#if toaster}
  <Toaster />
{/if}
