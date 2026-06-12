<script lang="ts" module>
  import type { Notification as NotificationType } from "@reintersect/effect/schema";
  import { Effect, Stream } from "effect";
  import { NotificationsRPCClient } from "$lib/effect/rpc";

  const notificationSubscriptionAtom = NotificationsRPCClient.runtime.fn(() =>
    Effect.gen(function* () {
      const client = yield* NotificationsRPCClient;

      return client("ListenNotifications", void 0);
    }).pipe(
      Effect.map((stream) =>
        stream.pipe(
          // Cap event accumulation at 100 to prevent memory growth in long sessions
          Stream.scan([] as NotificationType[], (acc, event) => {
            const updated = [...acc, event];
            return updated.length > 100 ? updated.slice(-100) : updated;
          }),
        ),
      ),
      Stream.unwrap,
    ),
  );
</script>

<script lang="ts">
  import type { QueryResultType } from "@reintersect/database/zero";
  import { mutators, queries } from "@reintersect/backend/zero";
  import { Result, useAtom } from "@reintersect/effect-atom-svelte";
  import { app } from "@todesktop/client-core";
  import { IsIdle } from "runed";
  import { onMount } from "svelte";
  import { toast } from "svelte-sonner";
  import { goto } from "$app/navigation";
  import GlobalNotificationDisplay from "$lib/components/notifications/GlobalNotificationDisplay.svelte";
  import { useZero, useZeroQuery } from "$lib/components/zero";
  import { DASHBOARD_URL } from "$lib/constants";
  import { desktop } from "$lib/desktopClient";
  import { useIsDesktop, useWindowFocus } from "$lib/hooks";
  import { dev } from "$lib/utils";

  const notificationsQuery = useZeroQuery(() =>
    queries.notifications.paginated({
      isRead: false,
      isArchived: false,
      dir: "backward",
      limit: 100,
    }),
  );
  const unreadCount = $derived(notificationsQuery.current?.length ?? 0);

  const isDesktop = useIsDesktop();

  $effect(() => {
    if (!isDesktop.current || unreadCount === undefined) return;

    app.setBadgeCount(unreadCount);
  });

  const focus = useWindowFocus();
  const z = useZero();
  const isIdle = new IsIdle({ timeout: 1000 });

  const sendLocalNotification = (notification: NotificationType) => {
    toast.custom(GlobalNotificationDisplay, {
      componentProps: {
        notification: notification as unknown as QueryResultType<
          typeof queries.notifications.list
        >[number],
      },
      duration: 5000,
      classes: {
        toast: "max-w-[1px]",
      },
      position: "top-left",
      unstyled: true,
    });
  };

  const sendSystemNotification = (notification: NotificationType) => {
    if (!("Notification" in window)) return;
    if (Notification.permission !== "granted") return;

    const notif = new Notification(notification.subject ?? "", {
      body: notification.body,
      icon: notification.avatar ?? undefined,
      tag: notification.id,
    });

    notif.onclick = () => {
      z.mutate(mutators.notifications.changeReadStatus({ id: notification.id, isRead: true }));
      // eslint-disable-next-line svelte/no-navigation-without-resolve
      goto(notification.redirectUrl?.replace(DASHBOARD_URL, "") ?? "/");
    };
  };

  const sendDesktopNotification = async (notification: NotificationType) => {
    await desktop.notify(notification);
  };

  const weDoneGotANotification = (notification: NotificationType) => {
    // we can just use web notifs and todekstop will deal with it for us
    // if (isDesktop.current) {
    //   await sendDesktopNotification(notification);
    //   return;
    // }

    if (!focus.value || isIdle.current) {
      sendSystemNotification(notification);
      return;
    }

    if (window.location.pathname !== "/") sendLocalNotification(notification);
  };

  const [events, startSubscription] = useAtom(notificationSubscriptionAtom);

  onMount(() => {
    startSubscription();

    const off = events.subscribe((event) => {
      const [res] = Result.getOrElse(event, () => null) ?? [];
      if (!res) return;

      if (dev) console.log("NEW NOTIFY EVENT!", res);

      weDoneGotANotification(res as NotificationType);

      return event;
    });

    return () => {
      off();
    };
  });
</script>
