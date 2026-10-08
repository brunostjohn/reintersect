<script lang="ts">
  import type { Snippet } from "svelte";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import { getContext, onDestroy, setContext } from "svelte";
  import { COMPLETE, ERRORED, setStoryZero, UNKNOWN } from "$lib/components/agents/storyZero";
  import { ZERO_CONTEXT_KEY } from "$lib/components/zero";

  interface Props {
    state: "loading" | "error" | "empty" | "populated";
    children: Snippet;
    memberRole?: "owner" | "admin" | "member";
    emailDomain?: string | null;
    autoJoin?: boolean;
  }

  const {
    state,
    children,
    memberRole = "member",
    emailDomain = null,
    autoJoin = false,
  }: Props = $props();

  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  queryClient.setQueryData(["authContext"], { dismissedDomainJoinOffer: null });

  const member = $derived({
    id: "member-story",
    role: memberRole,
    subtitle: "Product designer",
    user: {
      firstName: "Alexandria",
      lastName: "Montgomery",
      email: "alex@example.com",
      image: null,
    },
  });
  const workspace = $derived({
    id: "organization-story",
    name: "Design systems",
    logo: null,
    emailDomain,
    letUsersJoinByDomain: autoJoin,
  });

  setStoryZero((name) => {
    if (state === "loading") return { current: undefined, details: UNKNOWN };
    if (state === "error") return { current: undefined, details: ERRORED };
    if (state === "empty") return { current: undefined, details: COMPLETE };

    return { current: name?.startsWith("orgs.") ? workspace : member, details: COMPLETE };
  });

  const zero = getContext<Record<string, unknown>>(ZERO_CONTEXT_KEY);
  setContext(ZERO_CONTEXT_KEY, {
    ...zero,
    mutate: () => ({ client: Promise.resolve(), server: Promise.resolve() }),
  });

  onDestroy(() => queryClient.clear());
</script>

<QueryClientProvider client={queryClient}>
  <main class="min-h-screen bg-background text-foreground">{@render children()}</main>
</QueryClientProvider>
