<script lang="ts">
  import type { ContinuityRow as ContinuityRowType } from "./engine";
  import type { UnfinishedConversation } from "./useSuggestionSignals.svelte";
  import { setIsPhoneContext } from "@reintersect/ui";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import { setContext } from "svelte";
  import { COMPLETE, setStoryZero } from "$lib/components/agents/storyZero";
  import { AUTH_CTX_KEY } from "$lib/components/authGuard/context";
  import { turnStateFixture } from "$lib/story/turnStateFixtures";
  import ContinuityRow from "./ContinuityRow.svelte";

  type ContinuityStoryState = "awaitingApproval" | "running" | "failed" | "recent";

  interface Props {
    state?: ContinuityStoryState;
  }

  const { state = "awaitingApproval" }: Props = $props();

  const SESSION = { memberId: "member-story", orgId: "organization-story", userId: "user-story" };

  const APPROVAL_WINDOW_MS = 10 * 60_000;

  const now = Date.now();
  const awaiting = $derived(state === "awaitingApproval");
  const running = $derived(awaiting || state === "running");

  const row = $derived<ContinuityRowType>({
    conversationId: "continuity-story",
    title: "File the replication-lag follow-ups in Linear",
    reason: state === "awaitingApproval" ? "running" : state,
    lastMessageAt: now - 60_000,
    isRunning: running,
    hasError: state === "failed",
    hasUnreadReply: false,
    pullRequest: null,
    nextTodo: null,
    openTodoCount: 0,
    isFavourite: false,
  });

  const conversation = $derived({
    id: "continuity-story",
    title: "File the replication-lag follow-ups in Linear",
    memberId: SESSION.memberId,
    conversationType: "reintersect",
    ...turnStateFixture({
      id: "continuity-story",
      ongoingStreamId: running ? "stream-story" : null,
      hasError: state === "failed",
    }),
    lastMessageAt: now - 60_000,
    lastRespondedAt: now - 60_000,
    lastRespondedById: SESSION.memberId,
    readStates: { lastReadAt: now, markedUnreadAt: null },
    codingSandbox: undefined,
    toolApprovals: awaiting
      ? [{ id: "approval-story", status: "Pending", expiresAt: now + APPROVAL_WINDOW_MS }]
      : [],
  } as unknown as UnfinishedConversation);

  const noOp = () => undefined;

  setContext(AUTH_CTX_KEY, SESSION);
  setIsPhoneContext();
  setStoryZero(() => ({ current: undefined, details: COMPLETE }), undefined, SESSION);

  const queryClient = new QueryClient();
</script>

<QueryClientProvider client={queryClient}>
  <div class="w-[560px] max-w-full divide-y overflow-clip rounded-xl border bg-background">
    <ContinuityRow {row} {conversation} position={0} onOpen={noOp} onDismiss={noOp} />
  </div>
</QueryClientProvider>
