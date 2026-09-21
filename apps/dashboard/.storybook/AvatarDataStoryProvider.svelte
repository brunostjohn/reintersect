<script lang="ts">
  import type { Snippet } from "svelte";
  import { Tooltip } from "@reintersect/ui";
  import { setContext } from "svelte";
  import { AUTH_CTX_KEY } from "$lib/components/authGuard/context";
  import { ZERO_CONTEXT_KEY } from "$lib/components/zero";

  interface Props {
    children: Snippet;
    showMeMember?: boolean;
  }

  const SESSION = {
    memberId: "member-story",
    orgId: "organization-story",
    userId: "user-story",
  };

  setContext(AUTH_CTX_KEY, {
    ...SESSION,
    activeSubscription: undefined,
    featurebaseHash: undefined,
    featurebaseToken: undefined,
    intercomHash: undefined,
    intercomToken: undefined,
    meilisearchToken: undefined,
    subscriptions: [],
    usesPublicEmailDomain: false,
  });
  const { children, showMeMember = false }: Props = $props();

  setContext(ZERO_CONTEXT_KEY, {
    clientID: "storybook",
    context: SESSION,
    current: {
      preload: () => ({ complete: Promise.resolve(), cleanup: () => undefined }),
    },
    destroyView: () => undefined,
    // biome-ignore lint/complexity/useMaxParams: matches the Zero materialize boundary
    materialize: (
      _query: unknown,
      _refetch: () => void,
      _options: unknown,
      _args: unknown,
      queryName?: string,
    ) => ({
      current:
        queryName === "people.meMember" && showMeMember
          ? { id: SESSION.memberId, user: { firstName: "Ada", lastName: "Lovelace" } }
          : undefined,
      details: { type: "complete" as const },
      destroy: () => undefined,
      updateTTL: () => undefined,
    }),
  });
</script>

<Tooltip.Provider>
  <div class="bg-background p-6 text-foreground">{@render children()}</div>
</Tooltip.Provider>
