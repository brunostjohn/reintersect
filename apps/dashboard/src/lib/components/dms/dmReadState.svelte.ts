import { mutators, queries } from "@reintersect/zero";
import { useDebounce } from "runed";
import { onDestroy } from "svelte";
import {
  CHAT_IDLE_MS,
  MARK_READ_DEBOUNCE_MS,
} from "$lib/components/circleChat/chat/chatReadState.svelte";
import { useZeroMutation, useZeroQuery } from "$lib/components/zero";
import { useAppStartup } from "$lib/stores/appStartup.svelte";
import { useIsIdle } from "$lib/stores/idle.svelte";
import { firstUnreadMessageId } from "./dmUnread";

interface DmReadRow {
  readonly id: string;
  readonly fromMemberId: string;
}

interface DmReadStateOptions {
  readonly partnerId: () => string;
  readonly rows: () => ReadonlyArray<DmReadRow>;
  readonly complete: () => boolean;
  readonly permalinked: () => boolean;
}

export const useDmReadState = ({ partnerId, rows, complete, permalinked }: DmReadStateOptions) => {
  const startup = useAppStartup();
  const isIdle = useIsIdle(CHAT_IDLE_MS);

  const conversation = useZeroQuery(() =>
    queries.people.conversation({ fromMemberId: partnerId() }),
  );
  const markRead = useZeroMutation(() => ({ mutator: mutators.message.readMessages }));

  let initialUnread = $state<number | null>(null);
  let firstUnreadKey = $state<string | null>(null);
  const landing = { resolved: false };

  $effect(() => {
    const unread = conversation.current?.unreadCount;
    if (initialUnread === null && unread !== undefined) initialUnread = unread;
  });

  $effect(() => {
    if (landing.resolved || permalinked() || initialUnread === null) return;

    const loaded = rows();
    if (loaded.length === 0 || (loaded.length < initialUnread && !complete())) return;

    landing.resolved = true;
    firstUnreadKey = firstUnreadMessageId({
      rows: loaded,
      unread: initialUnread,
      partnerId: partnerId(),
    });
  });

  $effect(() => {
    if (rows().at(-1)?.fromMemberId !== partnerId()) firstUnreadKey = null;
  });

  const markReadDebounced = useDebounce((fromMemberId: string) => {
    if (isIdle.current || startup?.pending) return;

    void markRead.mutate({ fromMemberId });
  }, MARK_READ_DEBOUNCE_MS);

  onDestroy(() => {
    if (markReadDebounced.pending) void markReadDebounced.runScheduledNow();
  });

  return {
    get firstUnreadKey() {
      return firstUnreadKey;
    },
    get idle() {
      return isIdle.current;
    },
    get startupPending() {
      return startup?.pending ?? false;
    },
    markLatestRead: () => {
      void markReadDebounced(partnerId());
    },
  };
};
