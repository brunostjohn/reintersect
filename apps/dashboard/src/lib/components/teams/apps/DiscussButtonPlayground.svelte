<script lang="ts">
  import type { ZeroMutationErrorReporter } from "@reintersect/zero-svelte";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import { setContext } from "svelte";
  import { ZERO_CONTEXT_KEY } from "$lib/components/zero";
  import DiscussButton from "./DiscussButton.svelte";

  interface Props {
    alwaysVisible?: boolean;
    pending?: boolean;
  }

  const { alwaysVisible = false, pending = false }: Props = $props();

  const queryClient = new QueryClient();
  const session = { memberId: "member-story", orgId: "org-story", userId: "user-story" };
  const settled = Promise.resolve({ type: "success" });

  setContext<ZeroMutationErrorReporter>(Symbol.for("zero-mutation-reporter"), () => undefined);
  setContext(ZERO_CONTEXT_KEY, {
    clientID: "storybook",
    context: session,
    current: {},
    destroyView: () => undefined,
    mutateRaw: () => {
      const outcome = pending ? new Promise(() => undefined) : settled;

      return { client: outcome, server: outcome };
    },
  });
</script>

<QueryClientProvider client={queryClient}>
  <div class="group flex items-center justify-between gap-3 rounded-lg border p-3 text-foreground">
    <span class="truncate text-[13px]">Deploy failed on main</span>
    <DiscussButton postId="post-story" {alwaysVisible} />
  </div>
</QueryClientProvider>
