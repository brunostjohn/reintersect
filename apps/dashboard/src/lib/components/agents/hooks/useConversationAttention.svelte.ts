import { createId } from "@paralleldrive/cuid2";
import { NotificationKeys } from "@reintersect/effect/schema";
import { mutators } from "@reintersect/zero";
import { useDebounce } from "runed";
import { untrack } from "svelte";
import { on } from "svelte/events";
import { beforeNavigate } from "$app/navigation";
import { useAuthContext } from "$lib/components/authGuard/context";
import { useNotificationReadContext } from "$lib/components/notifications/readContext.svelte";
import { useZero } from "$lib/components/zero";
import { useWindowFocus } from "$lib/hooks/useWindowFocus.svelte";
import { useRealtimeActivity } from "$lib/realtimeActivity";
import { useIsIdle } from "$lib/stores/idle.svelte";

const READ_MARK_DEBOUNCE_MS = 1000;
const READ_MARK_IDLE_TIMEOUT_MS = 60_000;

class ConversationReadMarker {
  #z = useZero();
  #pendingConversationId: string | null = null;
  #reportedMark: string | null = null;
  #debouncedFlush = useDebounce(() => this.flush(), READ_MARK_DEBOUNCE_MS);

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

    this.#z.mutate(
      mutators.ai.markConversationRead({
        conversationId,
        readStateId: createId(),
        lastReadAt: Date.now(),
      }),
    );
  }
}

interface ConversationAttentionOptions {
  conversationId: () => string | undefined;
  conversationReady: () => boolean;
  lastRespondedAt: () => number | undefined;
}

export const useConversationAttention = ({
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
  const marker = new ConversationReadMarker();

  $effect(() => {
    const id = conversationId();
    if (!(id && conversationReady())) return;

    return activity.registerViewingAgentConversation(id);
  });

  $effect(() => {
    const id = conversationId();
    if (!id) return;

    const deleteKey = NotificationKeys.agentConversation(id);
    readContext.setActiveReadKey(deleteKey);
    z.mutate(mutators.notifications.deleteByDeleteKey({ deleteKey }));
    z.mutate(
      mutators.notifications.deleteByDeleteKey({
        deleteKey: NotificationKeys.agentConversationShare(id, auth.memberId),
      }),
    );

    return () => readContext.clearActiveReadKey(deleteKey);
  });

  $effect(() => {
    const id = conversationId();
    const respondedAt = lastRespondedAt();

    if (!id || respondedAt === undefined) return;
    if (isIdle.current || !windowFocus.value) return;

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
