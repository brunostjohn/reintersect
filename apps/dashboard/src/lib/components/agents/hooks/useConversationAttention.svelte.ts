import type { QueryResultType } from "@reintersect/database/zero";
import { createId } from "@paralleldrive/cuid2";
import { NotificationKeys } from "@reintersect/effect/schema";
import { mutators, queries } from "@reintersect/zero";
import { useDebounce } from "runed";
import { untrack } from "svelte";
import { on } from "svelte/events";
import { beforeNavigate } from "$app/navigation";
import { analytics } from "$lib/analytics";
import { conversationHasShares } from "$lib/components/agents/rows/shareEntries";
import { useAuthContext } from "$lib/components/authGuard/context";
import { useNotificationReadContext } from "$lib/components/notifications/readContext.svelte";
import { useZero, useZeroQuery } from "$lib/components/zero";
import { useWindowFocus } from "$lib/hooks/useWindowFocus.svelte";
import { useRealtimeActivity } from "$lib/realtimeActivity";
import { useAppStartup } from "$lib/stores/appStartup.svelte";
import { useIsIdle } from "$lib/stores/idle.svelte";

const READ_MARK_DEBOUNCE_MS = 1000;
const READ_MARK_IDLE_TIMEOUT_MS = 60_000;

type Conversation = QueryResultType<typeof queries.ai.conversation>;

const trackedSharedConversationOpens = new Set<string>();

class ConversationReadMarker {
  #z = useZero();
  #onFlushed: (conversationId: string) => void;
  #pendingConversationId: string | null = null;
  #reportedMark: string | null = null;
  #debouncedFlush = useDebounce(() => this.flush(), READ_MARK_DEBOUNCE_MS);

  constructor(onFlushed: (conversationId: string) => void) {
    this.#onFlushed = onFlushed;
  }

  report(conversationId: string, respondedAt: number) {
    const mark = `${conversationId}:${respondedAt}`;
    if (this.#reportedMark === mark) return;

    this.#reportedMark = mark;

    if (this.#pendingConversationId !== null && this.#pendingConversationId !== conversationId) {
      this.flush();
    }

    this.#pendingConversationId = conversationId;
    this.#debouncedFlush();
  }

  flush() {
    const conversationId = this.#pendingConversationId;
    if (conversationId === null) return;
    this.#pendingConversationId = null;

    this.#z.tryMutate(
      mutators.ai.markConversationRead({
        conversationId,
        readStateId: createId(),
        lastReadAt: Date.now(),
      }),
    );
    this.#onFlushed(conversationId);
  }
}

interface ConversationAttentionOptions {
  conversation: () => Conversation | undefined;
  conversationId: () => string | undefined;
  conversationReady: () => boolean;
  lastRespondedAt: () => number | undefined;
}

export const useConversationAttention = ({
  conversation,
  conversationId,
  conversationReady,
  lastRespondedAt,
}: ConversationAttentionOptions) => {
  const z = useZero();
  const auth = useAuthContext();
  const activity = useRealtimeActivity();
  const readContext = useNotificationReadContext();
  const isIdle = useIsIdle(READ_MARK_IDLE_TIMEOUT_MS);
  const windowFocus = useWindowFocus();
  const startup = useAppStartup();

  const trackSharedConversationOpen = (id: string) => {
    if (trackedSharedConversationOpens.has(id)) return;

    const row = conversation();
    if (!row || row.id !== id || !conversationHasShares(row)) return;

    trackedSharedConversationOpens.add(id);
    analytics.capture("agent_shared_conversation_opened", {
      conversation_id: id,
      is_owner: row.memberId === auth.memberId,
      share_kind: (row.sharedWithCircles?.length ?? 0) > 0 ? "circle" : "member",
    });
  };

  const marker = new ConversationReadMarker(trackSharedConversationOpen);

  const inboxQuery = useZeroQuery(() =>
    queries.notifications.list({ isRead: true, isArchived: false }),
  );
  const inboxDeleteKeys = $derived(
    new Set(inboxQuery.current?.flatMap(({ deleteKeys }) => deleteKeys) ?? []),
  );
  const pushedDeleteKeys = new Set<string>();

  $effect(() => {
    const id = conversationId();
    if (startup?.pending || !(id && conversationReady())) return;

    return activity.registerViewingAgentConversation(id);
  });

  $effect(() => {
    const id = conversationId();
    if (startup?.pending || !id) return;

    const deleteKey = NotificationKeys.agentConversation(id);
    readContext.setActiveReadKey(deleteKey);

    return () => readContext.clearActiveReadKey(deleteKey);
  });

  $effect(() => {
    const id = conversationId();
    if (startup?.pending || !id) return;

    for (const pushedKey of pushedDeleteKeys) {
      if (!inboxDeleteKeys.has(pushedKey)) pushedDeleteKeys.delete(pushedKey);
    }

    const deletableKeys = [
      NotificationKeys.agentConversation(id),
      NotificationKeys.agentConversationShare(id, auth.memberId),
    ].filter((deleteKey) => inboxDeleteKeys.has(deleteKey) && !pushedDeleteKeys.has(deleteKey));

    for (const deleteKey of deletableKeys) {
      pushedDeleteKeys.add(deleteKey);
      z.mutate(mutators.notifications.deleteByDeleteKey({ deleteKey }));
    }
  });

  $effect(() => {
    const id = conversationId();
    const respondedAt = lastRespondedAt();

    if (!id || respondedAt === undefined) return;
    if (startup?.pending || isIdle.current || !windowFocus.value) return;

    untrack(() => marker.report(id, respondedAt));
  });

  beforeNavigate(() => marker.flush());

  $effect(() => {
    const offVisibility = on(document, "visibilitychange", () => {
      if (document.hidden) marker.flush();
    });
    const offPageHide = on(window, "pagehide", () => marker.flush());

    return () => {
      offVisibility();
      offPageHide();
      marker.flush();
    };
  });
};
