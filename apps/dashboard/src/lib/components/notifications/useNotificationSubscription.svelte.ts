import type { NotificationDelivery } from "@reintersect/effect/schema";
import type { NotificationSubscriptionOptions } from "./types";
import { Atom, useAtom } from "@reintersect/effect-atom-svelte";
import { onMount } from "svelte";
import { on } from "svelte/events";
import { useZero } from "$lib/components/zero";
import { useWindowFocus } from "$lib/hooks";
import { useRealtimeActivity } from "$lib/realtimeActivity";
import { useNotificationReadContext } from "./readContext.svelte";
import { notificationSubscriptionAtom } from "./subscription";

export const useNotificationSubscription = (
  onDelivery: (delivery: NotificationDelivery) => void,
) => {
  const z = useZero();
  const focus = useWindowFocus();
  const readContext = useNotificationReadContext();
  const realtimeActivity = useRealtimeActivity();
  const [subscription, runSubscription] = useAtom(notificationSubscriptionAtom);

  onMount(() => {
    const callbacks: NotificationSubscriptionOptions = {
      onDisconnect: () => realtimeActivity.setNotificationStreamReady(false),
      onEvent: (event) => {
        realtimeActivity.setNotificationStreamReady(true);
        z.wakeUp();
        if ("kind" in event) {
          if (focus.value) readContext.refreshActiveReadKey();
        } else {
          onDelivery(event);
        }
      },
    };
    runSubscription(callbacks);

    const recover = () => {
      z.wakeUp();
      if (!subscription.current.waiting) runSubscription(callbacks);
    };
    const offFocus = on(window, "focus", recover);
    const offOnline = on(window, "online", recover);
    const offVisibility = on(document, "visibilitychange", () => {
      if (document.visibilityState === "visible") recover();
    });

    return () => {
      offFocus();
      offOnline();
      offVisibility();
      runSubscription(Atom.Interrupt);
      realtimeActivity.setNotificationStreamReady(false);
    };
  });
};
