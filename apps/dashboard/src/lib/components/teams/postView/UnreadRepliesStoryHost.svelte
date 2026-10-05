<script lang="ts">
  import type { ZeroVirtualListController } from "$lib/components/zero";
  import type { ConversationEvent } from "./types";
  import { setContext } from "svelte";
  import { ZERO_CONTEXT_KEY } from "$lib/components/zero";
  import { PostUnreadState } from "./postUnreadState.svelte";
  import UnreadReplies from "./UnreadReplies.svelte";

  export type UnreadRepliesStoryState =
    | "loading"
    | "empty"
    | "unread"
    | "read"
    | "error"
    | "sent"
    | "sent-unread"
    | "sent-busy"
    | "sent-error";

  interface Props {
    state: UnreadRepliesStoryState;
    compact?: boolean;
  }

  const { state: mode, compact = false }: Props = $props();

  const hasSentReply = $derived(
    mode === "sent" || mode === "sent-unread" || mode === "sent-busy" || mode === "sent-error",
  );
  const hasUnreadReplies = $derived(
    mode === "unread" || mode === "sent-unread" || mode === "sent-busy" || mode === "sent-error",
  );

  let interaction = $state(0);
  let destination = $state<string | number | null>(null);
  let action = $state("");
  const navigate = (label: string) => {
    interaction += 1;
    action = label;
  };

  setContext(ZERO_CONTEXT_KEY, {
    clientID: "unread-navigation-story",
    context: { memberId: "member-story", orgId: "org-story", userId: "user-story" },
    current: {},
    destroyView: () => undefined,
    materialize: () => ({
      current: undefined,
      details: { type: "complete" },
      destroy: () => undefined,
      updateTTL: () => undefined,
    }),
  });

  const unread = new PostUnreadState({
    get ready() {
      return mode !== "loading";
    },
    get refs() {
      return hasUnreadReplies
        ? [1, 2, 3].map((index) => ({
            replyId: `reply-${index}`,
            eventId: `event-${index}`,
            sortPath: `${index}`,
            parentReplyId: null,
            createdAt: index,
          }))
        : [];
    },
    postTime: 0,
    threads: [],
    viewport: null,
    viewportPosition: "before",
  });

  const controller: ZeroVirtualListController<ConversationEvent, { id: string; sortPath: string }> =
    {
      applyPendingStructuralChanges: () => undefined,
      scrollToIndex: () => navigate("Jumped to reply"),
      scrollToStart: () => navigate("Returned to post"),
      scrollToEnd: () => navigate("Reached the end"),
      navigateToEnd: () => navigate("Reached the end"),
      navigateToKey: (key) => {
        destination = key;
        navigate("Jumped to unread reply");
      },
      ensureVisible: (key) => {
        destination = key;
        navigate("Revealed reply");
      },
      followKey: () => undefined,
      spanOf: () => undefined,
      stopFollowing: () => undefined,
      followingKey: null,
      get navigationInteraction() {
        return interaction;
      },
      get navigationKey() {
        return destination;
      },
      get navigationPending() {
        return mode === "sent-busy";
      },
      openingPending: false,
      error: undefined,
      get navigationFailed() {
        return mode === "error" || mode === "sent-error";
      },
      viewportPosition: "before",
      viewportInsets: { top: 0, bottom: 0 },
      remove: () => undefined,
      refresh: () => undefined,
      loadedRows: [],
      get complete() {
        return mode !== "loading";
      },
      hasPendingStructuralChanges: false,
      pendingStructuralKeys: [],
      total: 0,
      provenStart: true,
      provenEnd: true,
      viewportRows: null,
      viewport: null,
      readerScroll: null,
    };
</script>

<main class="min-h-screen bg-background p-4 text-foreground">
  <div class="@container max-w-full" style:width={compact ? "360px" : "760px"}>
    <div class="relative flex min-h-28 items-end justify-center pb-6">
      <UnreadReplies
        {unread}
        {controller}
        postId="post-story"
        teamId="team-story"
        onViewSentReply={hasSentReply ? () => navigate("Viewing your reply") : undefined}
      />
    </div>
    <p class="text-center text-xs text-muted-foreground" aria-live="polite">{action}</p>
  </div>
</main>
