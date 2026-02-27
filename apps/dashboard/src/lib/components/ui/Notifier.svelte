<script lang="ts" module>
  import { NotificationsRPCClient } from "$lib/effect/rpc";
  import { Effect, Stream } from "effect";
  import type { Notification } from "@reintersect/backend/schema";

  const notificationSubscriptionAtom = NotificationsRPCClient.runtime.fn(() =>
    Effect.gen(function* () {
      const client = yield* NotificationsRPCClient;

      return client("ListenNotifications", void 0);
    }).pipe(
      Effect.map((stream) =>
        stream.pipe(
          // Cap event accumulation at 100 to prevent memory growth in long sessions
          Stream.scan<Notification[], Notification>([], (acc, event) => {
            const updated = [...acc, event];
            return updated.length > 100 ? updated.slice(-100) : updated;
          })
        )
      ),
      Stream.unwrap
    )
  );
</script>

<script lang="ts">
  import { useIsDesktop } from "$lib/hooks";
  import { desktop } from "$lib/desktopClient";
  import { toast } from "svelte-sonner";
  import GlobalNotificationDisplay from "$lib/components/notifications/GlobalNotificationDisplay.svelte";
  import type { QueryResultType } from "@reintersect/database/zero";
  import { IsIdle } from "runed";
  import { useWindowFocus } from "$lib/hooks";
  import { useZero, useZeroQuery } from "$lib/components/zero";
  import { mutators, queries } from "@reintersect/backend/zero";
  import { DASHBOARD_URL } from "$lib/constants";
  import { goto } from "$app/navigation";
  import { useAtom, Result } from "@reintersect/effect-atom-svelte";
  import { onMount } from "svelte";
  import { dev } from "$lib/utils";

  const notificationsQuery = useZeroQuery((ctx) =>
    queries.notifications({ memberId: ctx.memberId, isRead: false })
  );
  const unreadCount = $derived(notificationsQuery.current?.length ?? 0);

  const isDesktop = useIsDesktop();

  $effect(() => {
    if (!isDesktop.current || unreadCount === undefined) return;

    desktop.setBadgeCount(unreadCount);
  });

  const focus = useWindowFocus();
  const z = useZero();
  const isIdle = new IsIdle({ timeout: 1000 });

  const sendLocalNotification = (
    notification: QueryResultType<typeof queries.notifications>[number]
  ) => {
    // @ts-expect-error - class component hell
    toast.custom(GlobalNotificationDisplay, {
      componentProps: {
        notification,
      },
      duration: 5000,
      classes: {
        toast: "max-w-[1px]",
      },
      position: "top-left",
      unstyled: true,
    });
  };

  const sendSystemNotification = (
    notification: QueryResultType<typeof queries.notifications>[number]
  ) => {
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

  const sendDesktopNotification = async (
    notification: QueryResultType<typeof queries.notifications>[number]
  ) => {
    await desktop.notify(notification);
  };

  const weDoneGotANotification = async (
    notification: QueryResultType<typeof queries.notifications>[number]
  ) => {
    if (isDesktop.current) {
      await sendDesktopNotification(notification);
      return;
    }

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

      // @ts-expect-error - this is a hack to get the type to work
      weDoneGotANotification(res);

      return event;
    });

    return () => {
      off();
    };
  });
</script>
