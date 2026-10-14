<script lang="ts">
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import { COMPLETE, setStoryZero } from "$lib/components/agents/storyZero";
  import { callFixture } from "$lib/components/calls/block/callFixtures";
  import DmCallButton from "./DmCallButton.svelte";

  interface Props {
    open?: boolean;
  }

  const { open = false }: Props = $props();

  const OPEN_CALL = callFixture({
    id: "call-dm",
    teamId: null,
    postId: null,
    status: "live",
    presentCount: 1,
    presentMemberCount: 1,
  });

  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });

  setStoryZero(
    (queryName) => ({
      current: queryName === "calls.dmOpen" && open ? OPEN_CALL : undefined,
      details: COMPLETE,
    }),
    () => Promise.resolve(),
  );
</script>

<QueryClientProvider client={queryClient}>
  <div
    class="flex h-12 w-full max-w-md items-center gap-2 border-b border-border/70 bg-background px-3"
  >
    <p class="min-w-0 flex-1 truncate text-sm font-medium">Grace Hopper</p>
    <DmCallButton partnerMemberId="member-grace" partnerName="Grace Hopper" />
  </div>
</QueryClientProvider>
