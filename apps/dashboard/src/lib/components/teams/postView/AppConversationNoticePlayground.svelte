<script lang="ts">
  import type { ZeroMutationErrorReporter } from "@reintersect/zero-svelte";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import { setContext } from "svelte";
  import { ZERO_CONTEXT_KEY } from "$lib/components/zero";
  import AppConversationNotice from "./AppConversationNotice.svelte";

  interface Props {
    appStreamId?: string | null;
    promotedAt?: number | null;
    streamName?: string | null;
  }

  const {
    appStreamId = "stream-github",
    promotedAt = null,
    streamName = "GitHub",
  }: Props = $props();

  const queryClient = new QueryClient();
  const session = { memberId: "member-story", orgId: "org-story", userId: "user-story" };
  const settled = Promise.resolve({ type: "success" });

  const post = $derived({
    id: "post-story",
    appStreamId,
    promotedAt,
    author: { appStream: streamName === null ? null : { name: streamName } },
  });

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
  <main class="min-h-screen bg-background p-4 text-foreground sm:p-6">
    <div class="mx-auto flex max-w-screen-xl flex-col gap-6">
      <div class="h-px bg-border"></div>
      <AppConversationNotice {post} />
      <p class="text-lg font-semibold">Activity</p>
    </div>
  </main>
</QueryClientProvider>
