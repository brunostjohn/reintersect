import type { AppStream } from "$lib/components/teams/apps/types";
import type { AppStreamSubscriptions, AppStreamsSubscribed } from "./types";
import { createId } from "@paralleldrive/cuid2";
import { m } from "@reintersect/copy/messages";
import { mutators } from "@reintersect/zero";
import { Array } from "effect";
import { createContext } from "svelte";
import { isRevoked, isSubscribed } from "$lib/components/teams/apps/appConversation";
import { useZeroMutation } from "$lib/components/zero";

const [getAppStreamSubscriptions, setAppStreamSubscriptions] =
  createContext<AppStreamSubscriptions>();

export const provideAppStreamSubscriptions = (streams: () => ReadonlyArray<AppStream>) => {
  const subscribe = useZeroMutation(() => ({
    mutator: mutators.appStream.subscribe,
    key: ({ appStreamId }) => appStreamId,
    errorMessage: m.circles_apps_subscription_update_failed(),
  }));
  const unsubscribe = useZeroMutation(() => ({
    mutator: mutators.appStream.unsubscribe,
    key: ({ appStreamId }) => appStreamId,
    errorMessage: m.circles_apps_subscription_update_failed(),
  }));

  const open = $derived(Array.filter(streams(), (stream) => !isRevoked(stream)));
  const subscribedCount = $derived(Array.filter(open, isSubscribed).length);
  const subscribed = $derived.by((): AppStreamsSubscribed => {
    if (subscribedCount === 0) return "none";

    return subscribedCount === open.length ? "all" : "some";
  });

  const streamFor = (streamId: string) => streams().find(({ id }) => id === streamId);

  const setSubscribed = (stream: AppStream, next: boolean) => {
    if (isSubscribed(stream) === next) return;

    const mutation = next ? subscribe : unsubscribe;

    void mutation.mutate({ appStreamId: stream.id, id: createId() });
  };

  return setAppStreamSubscriptions({
    get subscribed() {
      return subscribed;
    },
    get subscribedCount() {
      return subscribedCount;
    },
    get total() {
      return open.length;
    },
    streamFor,
    isSubscribed: (streamId) => {
      const stream = streamFor(streamId);

      return stream !== undefined && isSubscribed(stream);
    },
    canSubscribe: (streamId) => open.some(({ id }) => id === streamId),
    toggle: (streamId) => {
      const stream = open.find(({ id }) => id === streamId);

      if (stream !== undefined) setSubscribed(stream, !isSubscribed(stream));
    },
    toggleAll: () => {
      const next = subscribed !== "all";

      for (const stream of open) setSubscribed(stream, next);
    },
  });
};

export const useAppStreamSubscriptions = () => getAppStreamSubscriptions();
