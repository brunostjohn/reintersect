<script lang="ts">
  import type { Snippet } from "svelte";
  import type { AuthContext } from "$lib/components/authGuard/types";
  import { spyOn } from "storybook/test";
  import { onMount, setContext } from "svelte";
  import { AUTH_CTX_KEY } from "$lib/components/authGuard/context";
  import { ZERO_CONTEXT_KEY } from "$lib/components/zero";
  import { MEILISEARCH_URL } from "$lib/constants";

  interface Props {
    children: Snippet;
    state?: "loading" | "error" | "empty" | "populated";
  }

  const { children, state = "empty" }: Props = $props();

  setContext<AuthContext>(AUTH_CTX_KEY, {
    memberId: "member-search-story",
    orgId: "organization-search-story",
    userId: "user-search-story",
    meilisearchToken: "search-story-token",
    featurebaseHash: undefined,
    featurebaseToken: undefined,
    intercomHash: undefined,
    intercomToken: undefined,
    usesPublicEmailDomain: false,
    activeSubscription: undefined,
    subscriptions: [],
  });

  setContext(ZERO_CONTEXT_KEY, {
    clientID: "search-storybook",
    context: {
      memberId: "member-search-story",
      orgId: "organization-search-story",
      userId: "user-search-story",
    },
    current: {},
    mutate: () => ({
      client: Promise.resolve({ type: "success" }),
      server: Promise.resolve({ type: "success" }),
    }),
    destroyView: () => undefined,
    materialize: () => ({
      current: [],
      details: { type: "complete" },
      destroy: () => undefined,
      updateTTL: () => undefined,
    }),
  });

  onMount(() => {
    const originalFetch = globalThis.fetch;
    const fetchMock = spyOn(globalThis, "fetch").mockImplementation((input, init) => {
      const url = input instanceof Request ? input.url : String(input);
      if (url !== `${MEILISEARCH_URL}/multi-search`) return originalFetch(input, init);
      if (state === "loading") return new Promise<Response>(() => {});
      if (state === "error") {
        return Promise.resolve(Response.json({ message: "Search unavailable" }, { status: 503 }));
      }

      return Promise.resolve(
        Response.json({
          hits:
            state === "populated"
              ? [
                  {
                    id: "circle-search-story",
                    name: "Product design",
                    slug: "product-design",
                    emoji: "🎨",
                    _federation: {
                      indexUid: "circles",
                      queriesPosition: 0,
                      weightedRankingScore: 1,
                    },
                  },
                ]
              : [],
          processingTimeMs: 1,
          query: "design",
        }),
      );
    });

    return () => fetchMock.mockRestore();
  });
</script>

<main class="h-svh bg-background text-foreground">
  {@render children()}
</main>
