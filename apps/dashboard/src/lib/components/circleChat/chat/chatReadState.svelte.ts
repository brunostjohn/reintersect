import type { CircleChatStreamRow } from "@reintersect/zero";
import { mutators, queries } from "@reintersect/zero";
import { teamHead, teamMemberReadState } from "@reintersect/zero/helpers";
import { useDebounce } from "runed";
import { onDestroy } from "svelte";
import { useAuthContext } from "$lib/components/authGuard/context";
import { useZeroMutation, useZeroQuery } from "$lib/components/zero";
import { useAppStartup } from "$lib/stores/appStartup.svelte";
import { useIsIdle } from "$lib/stores/idle.svelte";

interface UnreadRange {
  readonly after: string;
  readonly through: string;
}

interface ChatReadTarget {
  readonly teamId: string;
  readonly entryId: string;
}

interface ChatReadStateOptions {
  readonly teamId: () => string;
  readonly rows: () => ReadonlyArray<CircleChatStreamRow>;
  readonly keyOf: (entry: CircleChatStreamRow) => string;
}

export const MARK_READ_DEBOUNCE_MS = 300;
export const CHAT_IDLE_MS = 5000;

export const useChatReadState = ({ teamId, rows, keyOf }: ChatReadStateOptions) => {
  const auth = useAuthContext();
  const startup = useAppStartup();
  const isIdle = useIsIdle(CHAT_IDLE_MS);

  const membership = useZeroQuery(() => queries.circleChat.membership({ teamId: teamId() }));
  const markRead = useZeroMutation(() => ({ mutator: mutators.circleChat.markRead }));
  const readEntryId = $derived(
    membership.current === undefined
      ? null
      : teamMemberReadState(membership.current).chatReadEntryId,
  );
  const latestEntryId = $derived(
    membership.current?.team === undefined
      ? null
      : teamHead(membership.current.team).latestStreamEntryId,
  );

  let unread = $state.raw<UnreadRange | null>();

  const firstUnreadKey = $derived.by(() => {
    const range = unread;
    if (!range) return null;

    const first = rows().find(
      (entry) =>
        entry.id > range.after &&
        entry.id <= range.through &&
        entry.message?.author?.memberId !== auth.memberId,
    );

    return first ? keyOf(first) : null;
  });

  $effect(() => {
    if (unread !== undefined || !membership.complete) return;

    const after = readEntryId;
    const through = latestEntryId;

    unread = after !== null && through !== null && through > after ? { after, through } : null;
  });

  const markReadDebounced = useDebounce((target: ChatReadTarget) => {
    if (isIdle.current || startup?.pending) return;

    void markRead.mutate(target);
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
      const latest = rows().at(-1)?.id;
      if (latest === undefined || (readEntryId !== null && latest <= readEntryId)) return;

      void markReadDebounced({ teamId: teamId(), entryId: latest });
    },
  };
};
