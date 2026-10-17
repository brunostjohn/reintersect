import type { AppStream } from "@/components/circles/types";
import type { AppStreamsSubscribed } from "./types";
import { createId } from "@paralleldrive/cuid2";
import { m } from "@reintersect/copy/messages";
import { useZero } from "@reintersect/database/zero/react";
import { mutators } from "@reintersect/zero";
import { Array } from "effect";
import { isStreamSubscribed } from "@/components/circles/appStreamUnseen";
import { observeMutation } from "@/lib/optimisticMutation";
import { showToast } from "@/lib/toast";

export const isStreamRevoked = ({ revokedAt }: Pick<AppStream, "revokedAt">) => revokedAt != null;

const subscribedState = (
  streams: ReadonlyArray<AppStream>,
): { subscribed: AppStreamsSubscribed; count: number; total: number } => {
  const open = Array.filter(streams, (stream) => !isStreamRevoked(stream));
  const count = Array.filter(open, isStreamSubscribed).length;

  if (count === 0) return { subscribed: "none", count, total: open.length };

  return { subscribed: count === open.length ? "all" : "some", count, total: open.length };
};

export const useAppStreamSubscriptions = (streams: ReadonlyArray<AppStream>) => {
  const zero = useZero();
  const open = Array.filter(streams, (stream) => !isStreamRevoked(stream));
  const state = subscribedState(streams);

  const setSubscribed = (stream: AppStream, next: boolean) => {
    if (isStreamSubscribed(stream) === next) return;

    const mutator = next ? mutators.appStream.subscribe : mutators.appStream.unsubscribe;
    const outcome = observeMutation(() =>
      zero.mutate(mutator({ appStreamId: stream.id, id: createId() })),
    );

    void outcome.confirmed.then((confirmed) => {
      if (!confirmed) {
        showToast({ kind: "error", title: m.circles_apps_subscription_update_failed() });
      }
    });
  };

  const streamFor = (streamId: string) => streams.find(({ id }) => id === streamId);

  return {
    ...state,
    streamFor,
    isSubscribed: (streamId: string) => {
      const stream = streamFor(streamId);

      return stream !== undefined && isStreamSubscribed(stream);
    },
    canSubscribe: (streamId: string) => open.some(({ id }) => id === streamId),
    toggle: (streamId: string) => {
      const stream = open.find(({ id }) => id === streamId);

      if (stream !== undefined) setSubscribed(stream, !isStreamSubscribed(stream));
    },
    toggleAll: () => {
      const next = state.subscribed !== "all";

      for (const stream of open) setSubscribed(stream, next);
    },
  };
};

export type AppStreamSubscriptions = ReturnType<typeof useAppStreamSubscriptions>;
