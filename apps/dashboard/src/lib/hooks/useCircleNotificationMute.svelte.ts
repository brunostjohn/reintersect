import type { NotificationMuteWindow } from "@reintersect/effect/schema";
import type { NotificationMuteChoice } from "@reintersect/zero/mutations";
import { m } from "@reintersect/copy/messages";
import { mutators } from "@reintersect/zero";
import { useZero } from "$lib/components/zero";
import { standardErrorHandler } from "$lib/utils";
import { useNotificationMuteWindow } from "./useNotificationMuteWindow.svelte";

interface UseCircleNotificationMuteOptions {
  member: NotificationMuteWindow | undefined;
  teamSlug: string;
}

export const useCircleNotificationMute = (options: () => UseCircleNotificationMuteOptions) => {
  const z = useZero();
  const member = $derived(options().member);
  const teamSlug = $derived(options().teamSlug);
  const muteWindow = useNotificationMuteWindow(() => member);

  let isPending = $state(false);

  const setMute = async (choice: NotificationMuteChoice) => {
    if (isPending) return false;

    try {
      isPending = true;

      const { client, server } = z.mutate(
        mutators.teamMember.setNotificationMute({ teamSlug, ...choice }),
      );
      void server.then(
        (result) => {
          if (result.type === "error") {
            standardErrorHandler(m.errors_circle_mute_update_failed(), result.error);
          }
        },
        (error) => standardErrorHandler(m.errors_circle_mute_update_failed(), error),
      );

      const optimistic = await client.catch(() => ({ type: "error" as const }));
      return optimistic.type !== "error";
    } finally {
      isPending = false;
    }
  };

  return {
    get isReady() {
      return member !== undefined;
    },
    get isMuted() {
      return muteWindow.isMuted;
    },
    get isPending() {
      return isPending;
    },
    get mutedAt() {
      return muteWindow.mutedAt;
    },
    get mutedUntil() {
      return muteWindow.mutedUntil;
    },
    setMute,
  };
};

export type CircleNotificationMute = ReturnType<typeof useCircleNotificationMute>;
