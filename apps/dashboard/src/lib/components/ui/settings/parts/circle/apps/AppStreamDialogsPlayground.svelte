<script lang="ts">
  import type { ToolkitSummary } from "@reintersect/backend/schema";
  import type { ZeroMutationErrorReporter } from "@reintersect/zero-svelte";
  import type { Snippet } from "svelte";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import { setContext } from "svelte";
  import { ZERO_CONTEXT_KEY } from "$lib/components/zero";
  import { appStreamLogosQueryKey } from "./AppStreamLogoPicker.svelte";

  interface Props {
    children: Snippet;
    logos?: ReadonlyArray<ToolkitSummary>;
  }

  const { children, logos }: Props = $props();

  const queryClient = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
  const session = { memberId: "member-story", orgId: "org-story", userId: "user-story" };
  const settled = Promise.resolve({ type: "success" });

  // svelte-ignore state_referenced_locally
  if (logos !== undefined) {
    queryClient.setQueryData(appStreamLogosQueryKey(""), { items: logos, nextCursor: null });
  }

  setContext<ZeroMutationErrorReporter>(Symbol.for("zero-mutation-reporter"), () => undefined);
  setContext(ZERO_CONTEXT_KEY, {
    clientID: "storybook",
    context: session,
    current: {},
    destroyView: () => undefined,
    mutateRaw: () => ({ client: settled, server: settled }),
  });
</script>

<QueryClientProvider client={queryClient}>
  <main class="min-h-screen bg-background text-foreground">
    {@render children()}
  </main>
</QueryClientProvider>
