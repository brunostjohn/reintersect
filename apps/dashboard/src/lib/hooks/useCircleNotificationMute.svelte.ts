import type { TeamNotificationMutePreset } from "@reintersect/zero/mutations";
import { useTimeout } from "@reintersect/ui";
import { mutators } from "@reintersect/zero";
import { Duration } from "effect";
import { useZero } from "$lib/components/zero";
import { standardErrorHandler } from "$lib/utils";

interface CircleNotificationMuteMember {
  notificationsMutedAt: number | null;
  notificationsMutedUntil: number | null;
}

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
  const isMuted = $derived.by(() => {
    void expiryEpoch;
    return mutedAt !== null && (mutedUntil === null || mutedUntil > Date.now());
  });

  const expiry = useTimeout(() => ({
    time:
      mutedUntil === null
        ? Duration.infinity
        : Duration.millis(Math.max(0, mutedUntil - Date.now())),
    execute: () => {
      expiryEpoch++;
      if (mutedUntil !== null && mutedUntil > Date.now()) expiry.restart();
    },
  }));

  $effect(() => {
    const hasActiveTimedMute = mutedAt !== null && mutedUntil !== null && mutedUntil > Date.now();

    if (!hasActiveTimedMute) {
      expiry.stop();
      return;
    }

    expiry.start();
    return expiry.stop;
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
            standardErrorHandler("Failed to update circle mute", result.error);
          }
        },
        (error) => standardErrorHandler("Failed to update circle mute", error),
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
      return isMuted;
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
