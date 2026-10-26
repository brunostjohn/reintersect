<script lang="ts">
  import type { QueryResultType } from "@reintersect/database/zero";
  import {
    CALL_RINGING_NOTIFICATION_TYPE,
    type NotificationDelivery,
    normalizeNotificationType,
  } from "@reintersect/effect/schema";
  import { mutators, type queries } from "@reintersect/zero";
  import { captureException } from "@sentry/sveltekit";
  import {
    app,
    notification as desktopNotification,
    nativeWindow,
    platform,
  } from "@todesktop/client-core";
  import { Effect, Option, Schema } from "effect";
  import { getAllContexts, onMount } from "svelte";
  import { toast } from "svelte-sonner";
  import { goto, preloadCode } from "$app/navigation";
  import { analytics } from "$lib/analytics";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import GlobalNotificationDisplay from "$lib/components/notifications/GlobalNotificationDisplay.svelte";
  import NotificationTargetPrefetch from "$lib/components/notifications/NotificationTargetPrefetch.svelte";
  import { useNotificationReadContext } from "$lib/components/notifications/readContext.svelte";
  import { useNotificationSubscription } from "$lib/components/notifications/useNotificationSubscription.svelte";
  import {
    notificationTargetUrl,
    toAppPath,
    toNotificationOpenPath,
  } from "$lib/components/ui/notificationNavigation";
  import { shouldPresentNotificationToast } from "$lib/components/ui/notificationToast";
  import { useZero } from "$lib/components/zero";
  import { PushRPCClient, ReintersectClientRuntime } from "$lib/effect";
  import { useIsDesktop, useWindowFocus } from "$lib/hooks";
  import { usePresence } from "$lib/presence";
  import {
    closeBrowserNotificationsByIds,
    getBrowserNotificationIds,
    isEphemeralNotificationData,
    toBrowserNotificationArgs,
    usePushNotifications,
  } from "$lib/pushNotifications";

  const isDesktop = useIsDesktop();
  const authContext = useAuthContext();
  const focus = useWindowFocus();
  const notificationReadContext = useNotificationReadContext();
  const presence = usePresence();
  const pushNotifications = usePushNotifications();
  const z = useZero();
  const contexts = getAllContexts();

  const prefetchMessageSchema = Schema.Struct({
    type: Schema.Literal("prefetchNotification"),
    organizationId: Schema.String,
    redirectUrl: Schema.String,
  });

  let prefetchDeliveries = $state<Pick<NotificationDelivery, "organizationId" | "redirectUrl">[]>(
    [],
  );

  const prefetchNotification = (
    delivery: Pick<NotificationDelivery, "organizationId" | "redirectUrl">,
  ) => {
    if (!delivery.redirectUrl || delivery.organizationId !== authContext.orgId) return;

    const redirectUrl = toAppPath(delivery.redirectUrl, window.location.origin);
    if (
      prefetchDeliveries.some(
        (target) =>
          target.organizationId === delivery.organizationId && target.redirectUrl === redirectUrl,
      )
    )
      return;

    prefetchDeliveries = [
      ...prefetchDeliveries,
      { organizationId: delivery.organizationId, redirectUrl },
    ];
    void Promise.all([preloadCode("/open-notification"), preloadCode(redirectUrl)]).catch(
      captureException,
    );
  };

  onMount(() => {
    const { serviceWorker } = navigator;
    if (!serviceWorker) return;

    const onMessage = (event: MessageEvent) => {
      const delivery = Schema.decodeUnknownOption(prefetchMessageSchema)(event.data);
      if (Option.isSome(delivery)) prefetchNotification(delivery.value);
    };

    serviceWorker.addEventListener("message", onMessage);
    return () => serviceWorker.removeEventListener("message", onMessage);
  });

  const sendLocalNotification = (delivery: NotificationDelivery) => {
    prefetchNotification(delivery);
    toast.custom(GlobalNotificationDisplay, {
      componentProps: {
        organizationId: delivery.organizationId,
        contexts,
        notification: delivery as unknown as NonNullable<
          QueryResultType<typeof queries.notifications.byId>
        >,
      },
      duration: 5000,
      classes: {
        toast:
          "w-full group-[.toaster]:border-transparent group-[.toaster]:bg-transparent group-[.toaster]:shadow-none",
      },
      position: "top-center",
      unstyled: true,
    });
    analytics.capture("notification_toast_presented", {
      notification_id: delivery.id,
      notification_type: normalizeNotificationType(delivery.notificationType),
      push_subscribed: pushNotifications.isSubscribed,
    });
  };

  const sendSystemNotification = (delivery: NotificationDelivery) => {
    const [title, options] = toBrowserNotificationArgs(delivery);
    const onClick = (close: () => void) => {
      if (isDesktop.current) {
        void app.focus({ steal: true }).catch(captureException);
      } else {
        window.focus();
      }

      void goto(
        toNotificationOpenPath({
          notificationId: delivery.id,
          notificationType: delivery.notificationType,
          channel: isDesktop.current ? "desktop" : "browser",
          organizationId: delivery.organizationId,
          origin: window.location.origin,
          redirectUrl: notificationTargetUrl({
            data: delivery.data,
            redirectUrl: delivery.redirectUrl,
          }),
        }),
      ).catch(captureException);

      close();
      if (!isEphemeralNotificationData(delivery.data)) {
        z.tryMutate(mutators.notifications.changeReadStatus({ id: delivery.id, isRead: true }));
      }
      void closeBrowserNotificationsByIds([delivery.id]);
    };

    if (isDesktop.current) {
      prefetchNotification(delivery);

      const showDesktopNotification = async () => {
        const ref = await desktopNotification.create({ title, body: options.body });
        const clickListener = desktopNotification.on(
          "click",
          () => onClick(() => void desktopNotification.close({ ref }).catch(captureException)),
          { ref },
        );
        const closeListener = desktopNotification.on(
          "close",
          () => void clearListeners().catch(captureException),
          { ref },
        );
        const clearListeners = () =>
          Promise.all([clickListener, closeListener].map(async (listener) => (await listener)()));

        try {
          await Promise.all([clickListener, closeListener]);
          await desktopNotification.show({ ref });
        } catch (error) {
          await clearListeners().catch(captureException);
          throw error;
        }
      };

      void showDesktopNotification().catch(captureException);
      return;
    }

    if (!("Notification" in window) || Notification.permission !== "granted") return;

    const browserNotification = new Notification(title, options);
    prefetchNotification(delivery);
    browserNotification.onclick = () => onClick(() => browserNotification.close());
  };

  const requestAttention = () => {
    if (!isDesktop.current) return;

    if (platform.os.getOSPlatform() === "darwin") {
      void app.dock.bounce("informational");
    } else {
      void nativeWindow.flashFrame({}, true);
    }
  };

  const handleNotification = (delivery: NotificationDelivery) => {
    const silenced =
      presence?.silencesAlert(delivery.notificationType === CALL_RINGING_NOTIFICATION_TYPE) ??
      false;

    if (focus.value) {
      if (!isEphemeralNotificationData(delivery.data)) {
        notificationReadContext.notifyReceived(delivery.readKeys);
      }
      if (
        !silenced &&
        shouldPresentNotificationToast(delivery) &&
        !notificationReadContext.isReading(delivery.readKeys)
      ) {
        sendLocalNotification(delivery);
      }
      return;
    }

    if (silenced || pushNotifications.isSubscribed) {
      prefetchNotification(delivery);
      return;
    }

    sendSystemNotification(delivery);
    requestAttention();
  };

  const reconcilePushNotifications = async () => {
    const ids = await getBrowserNotificationIds();
    if (ids.length === 0) return;

    const { activeIds } = await ReintersectClientRuntime.runPromise(
      Effect.gen(function* () {
        const push = yield* PushRPCClient;

        return yield* push.ReconcilePushNotifications({ ids });
      }),
    );
    const active = new Set(activeIds);

    await closeBrowserNotificationsByIds(ids.filter((id) => !active.has(id)));
  };

  $effect(() => {
    if (!focus.value || isDesktop.current) return;

    void reconcilePushNotifications().catch((error) => {
      // biome-ignore lint/suspicious/noConsole: focus reconciliation is best effort and observable
      console.error("Failed to reconcile visible push notifications", error);
    });
  });

  useNotificationSubscription(handleNotification);
</script>

{#each prefetchDeliveries as delivery (delivery)}
  <NotificationTargetPrefetch
    redirectUrl={delivery.organizationId === authContext.orgId ? delivery.redirectUrl : undefined}
    onExpire={() => {
      prefetchDeliveries = prefetchDeliveries.filter((target) => target !== delivery);
    }}
  />
{/each}
