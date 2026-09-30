import { mutators } from "@reintersect/zero";
import { isUnpromotedAppConversation } from "$lib/components/teams/apps/appConversation";
import { useZeroMutation } from "$lib/components/zero";
import { useAppStartup } from "$lib/stores/appStartup.svelte";

export const APP_CONVERSATION_DWELL_MS = 15_000;

interface DwellPost {
  readonly id: string;
  readonly appStreamId: string | null;
  readonly promotedAt: number | null;
}

interface AppConversationDwellSource {
  readonly post: DwellPost;
}

const engagedPostIds = new Set<string>();

export const useAppConversationDwell = (source: () => AppConversationDwellSource) => {
  const startup = useAppStartup();
  const engage = useZeroMutation(() => ({
    mutator: mutators.appConversation.engage,
    key: (args) => args.postId,
  }));

  const postId = $derived.by(() => {
    const { post } = source();
    if (!isUnpromotedAppConversation(post) || engagedPostIds.has(post.id)) return;

    return post.id;
  });

  $effect(() => {
    const id = postId;
    if (startup?.pending || id === undefined) return;

    const dwell = {
      remaining: APP_CONVERSATION_DWELL_MS,
      startedAt: 0,
      timeout: undefined as ReturnType<typeof setTimeout> | undefined,
    };

    const complete = () => {
      dwell.timeout = undefined;
      engagedPostIds.add(id);
      void engage.mutate({ postId: id, signal: "dwell" });
    };

    const resume = () => {
      if (dwell.timeout !== undefined || engagedPostIds.has(id)) return;

      dwell.startedAt = Date.now();
      dwell.timeout = setTimeout(complete, dwell.remaining);
    };

    const pause = () => {
      if (dwell.timeout === undefined) return;

      clearTimeout(dwell.timeout);
      dwell.timeout = undefined;
      dwell.remaining -= Date.now() - dwell.startedAt;
    };

    const sync = () => {
      if (document.visibilityState === "visible") {
        resume();
        return;
      }

      pause();
    };

    sync();
    document.addEventListener("visibilitychange", sync);

    return () => {
      document.removeEventListener("visibilitychange", sync);
      pause();
    };
  });
};
