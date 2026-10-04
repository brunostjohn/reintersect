<script lang="ts">
  import type { Snippet } from "svelte";
  import { setIsPhoneContext } from "@reintersect/ui";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import { setContext } from "svelte";
  import { COMPLETE, setStoryZero } from "$lib/components/agents/storyZero";
  import { AUTH_CTX_KEY } from "$lib/components/authGuard/context";

  interface Props {
    children: Snippet;
  }

  const { children }: Props = $props();

  const SESSION = { memberId: "member-story", orgId: "organization-story", userId: "user-story" };
  const MUTATION_REPORTER_KEY = Symbol.for("zero-mutation-reporter");

  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });

  setContext(AUTH_CTX_KEY, SESSION);
  setContext(MUTATION_REPORTER_KEY, () => undefined);
  setIsPhoneContext();
  setStoryZero(
    () => ({ current: undefined, details: COMPLETE }),
    () => Promise.resolve(),
  );
</script>

<QueryClientProvider client={queryClient}>
  <main class="min-h-screen bg-background text-foreground">{@render children()}</main>
</QueryClientProvider>
