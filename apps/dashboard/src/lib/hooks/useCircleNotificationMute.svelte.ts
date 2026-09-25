import type { TeamNotificationMutePreset } from "@reintersect/zero/mutations";
import { m } from "@reintersect/copy/messages";
import { mutators } from "@reintersect/zero";
import { useZero } from "$lib/components/zero";
import { standardErrorHandler } from "$lib/utils";
import {
  type CircleNotificationMuteMember,
  getNextCircleNotificationUnmuteAt,
  isCircleNotificationMuted,
} from "./circleNotificationMute";

interface UseCircleNotificationMuteOptions {
  member: CircleNotificationMuteMember | undefined;
  teamSlug: string;
}

export const useCircleNotificationMute = (options: () => UseCircleNotificationMuteOptions) => {
  const z = useZero();
  const member = $derived(options().member);
  const teamSlug = $derived(options().teamSlug);

  let isPending = $state(false);
  let expiryEpoch = $state(0);

  const mutedAt = $derived(member?.notificationsMutedAt ?? null);
  const mutedUntil = $derived(member?.notificationsMutedUntil ?? null);
  const muteState = $derived.by(() => {
    void expiryEpoch;
    const now = Date.now();

    return {
      isMuted: isCircleNotificationMuted(member, now),
      nextUnmuteAt: getNextCircleNotificationUnmuteAt(member, now),
    };
  });

  $effect(() => {
    const { nextUnmuteAt } = muteState;
    if (nextUnmuteAt === null) return;

    const expiry = setTimeout(
      () => {
        expiryEpoch++;
      },
      Math.max(0, nextUnmuteAt - Date.now()),
    );

    return () => clearTimeout(expiry);
  });

  const setMute = async (preset: TeamNotificationMutePreset | null) => {
    if (isPending) return false;

    try {
      isPending = true;

      const { client, server } = z.mutate(
        mutators.teamMember.setNotificationMute({ teamSlug, preset }),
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
      return muteState.isMuted;
    },
    get isPending() {
      return isPending;
    },
    get mutedAt() {
      return mutedAt;
    },
    get mutedUntil() {
      return mutedUntil;
    },
    setMute,
  };
};

export type CircleNotificationMute = ReturnType<typeof useCircleNotificationMute>;
