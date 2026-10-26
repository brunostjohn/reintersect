import { m } from "@reintersect/copy/messages";
import * as Sentry from "@sentry/react-native";
import { Effect, Option, Schema } from "effect";
import Constants from "expo-constants";
import * as Device from "expo-device";
import * as Notifications from "expo-notifications";
import { type Href, router, usePathname } from "expo-router";
import * as SecureStore from "expo-secure-store";
import { useCallback, useEffect, useRef, useState } from "react";
import { Alert, AppState, Platform } from "react-native";
import { dndSilencesPush, type SilencesAlert } from "@/components/memberStatus/pushDnd";
import { auth } from "@/lib/auth";
import { APIClient } from "@/lib/effect/api";
import { ReintersectClientRuntime } from "@/lib/effect/client";
import { usePresenceReader } from "@/lib/presence/context";
import { pushTargetUrl } from "@/lib/pushTarget";
import { redirectUrlToRoute } from "@/lib/routes";

const PushNotificationData = Schema.Struct({
  notificationId: Schema.optional(Schema.String),
  redirectUrl: Schema.optional(Schema.String),
  organizationId: Schema.optional(Schema.String),
  threadKey: Schema.optional(Schema.String),
  activitySubjectKey: Schema.optional(Schema.String),
  activityFocus: Schema.optional(Schema.String),
});

type PushNotificationData = typeof PushNotificationData.Type;

const decodePushData = (value: unknown) =>
  Option.getOrNull(Schema.decodeUnknownOption(PushNotificationData)(value));

const sharesThread = (request: Notifications.NotificationRequest, data: PushNotificationData) => {
  const other = decodePushData(request.content.data);
  return (
    (data.threadKey !== undefined && other?.threadKey === data.threadKey) ||
    (data.notificationId !== undefined && other?.notificationId === data.notificationId)
  );
};

interface DismissThreadOptions {
  readonly data: PushNotificationData | null;
  readonly keepIdentifier?: string;
}

const dismissThread = ({ data, keepIdentifier }: DismissThreadOptions) => {
  if (!(data?.threadKey || data?.notificationId)) return;
  Notifications.getPresentedNotificationsAsync()
    .then((presented) =>
      Promise.all(
        presented
          .filter(
            ({ request }) => request.identifier !== keepIdentifier && sharesThread(request, data),
          )
          .map(({ request }) => Notifications.dismissNotificationAsync(request.identifier)),
      ),
    )
    .catch((error) => Sentry.captureException(error));
};

interface PushState {
  lastKnownPathname: string | null;
  lastKnownOrganizationId: string | null;
  inboxPrompted: boolean;
  pendingNavigation: PendingPushNavigation | null;
  coldStartHandled: boolean;
  silencesAlert: SilencesAlert | null;
}

const pushState: PushState = {
  lastKnownPathname: null,
  lastKnownOrganizationId: null,
  inboxPrompted: false,
  pendingNavigation: null,
  coldStartHandled: false,
  silencesAlert: null,
};

const routePathname = (route: Href | null) => {
  if (!route) return null;
  if (typeof route === "string") return route.split("?")[0];
  return Object.entries(route.params ?? {}).reduce<string>(
    (path, [name, value]) => path.replace(`[${name}]`, encodeURIComponent(String(value))),
    route.pathname,
  );
};

Notifications.setNotificationHandler({
  handleNotification: (notification) => {
    const data = decodePushData(notification.request.content.data);
    const pathname = routePathname(redirectUrlToRoute(data?.redirectUrl));
    const inActiveWorkspace =
      !data?.organizationId || data.organizationId === pushState.lastKnownOrganizationId;
    const targetsCurrentScreen =
      pushState.lastKnownPathname !== null &&
      pathname === pushState.lastKnownPathname &&
      inActiveWorkspace;
    const silenced = dndSilencesPush({
      silencesAlert: pushState.silencesAlert,
      inActiveWorkspace,
      pathname,
    });
    const shown = !(targetsCurrentScreen || silenced);

    dismissThread({ data, keepIdentifier: notification.request.identifier });

    return Promise.resolve({
      shouldPlaySound: false,
      shouldSetBadge: false,
      shouldShowBanner: shown,
      shouldShowList: shown,
    });
  },
});

export const usePushDndGate = () => {
  const { silencesAlert } = usePresenceReader();

  useEffect(() => {
    pushState.silencesAlert = silencesAlert;
    return () => {
      pushState.silencesAlert = null;
    };
  }, [silencesAlert]);
};

const clearAppBadge = () => {
  Notifications.setBadgeCountAsync(0).catch((error) => Sentry.captureException(error));
};

const getProjectId = (): string | undefined =>
  Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId ?? undefined;

const PUSH_TOKEN_KEY = "reintersect.expoPushToken";

interface RegistrablePushToken {
  expoPushToken: string;
  platform: "ios" | "android";
  deviceName: Option.Option<string>;
}

const getDevicePushToken = async (): Promise<RegistrablePushToken | null> => {
  const platform = Platform.OS;
  if (platform !== "ios" && platform !== "android") return null;

  const { status } = await Notifications.getPermissionsAsync();
  if (status !== "granted") return null;

  if (Platform.OS === "android") {
    await Notifications.setNotificationChannelAsync("default", {
      importance: Notifications.AndroidImportance.DEFAULT,
      name: m.mobile_hooks_usepushnotifications_default(),
    });
  }

  if (!Device.isDevice) return null;

  const projectId = getProjectId();
  const { data: expoPushToken } = await Notifications.getExpoPushTokenAsync(
    projectId ? { projectId } : undefined,
  );

  return {
    deviceName: Option.fromNullable(Device.deviceName),
    expoPushToken,
    platform,
  };
};

const registerPushToken = (token: RegistrablePushToken) =>
  Effect.gen(function* () {
    const client = yield* APIClient;
    return yield* client.PushTokens.registerPushToken({ payload: token });
  });

const unregisterPushTokenEffect = (expoPushToken: string) =>
  Effect.gen(function* () {
    const client = yield* APIClient;
    return yield* client.PushTokens.unregisterPushToken({ payload: { expoPushToken } });
  });

export const unregisterPushToken = async (): Promise<void> => {
  try {
    const expoPushToken = await SecureStore.getItemAsync(PUSH_TOKEN_KEY);
    if (!expoPushToken) return;
    await ReintersectClientRuntime.runPromise(unregisterPushTokenEffect(expoPushToken));
    await SecureStore.deleteItemAsync(PUSH_TOKEN_KEY);
  } catch (error) {
    Sentry.captureException(error);
  }
};

const syncPushToken = async () => {
  const token = await getDevicePushToken();
  if (!token) {
    await unregisterPushToken();
    return;
  }
  await ReintersectClientRuntime.runPromise(registerPushToken(token));
  await SecureStore.setItemAsync(PUSH_TOKEN_KEY, token.expoPushToken);
};

export const requestInboxPushPermission = async () => {
  if (pushState.inboxPrompted) return;
  pushState.inboxPrompted = true;
  await requestPushPermission();
};

export const requestPushPermission = async () => {
  const { status } = await Notifications.getPermissionsAsync();
  if (status === "undetermined") await Notifications.requestPermissionsAsync();
  await syncPushToken();
};

interface PendingPushNavigation {
  responseId: string;
  route: Href;
  organizationId: string | null;
}

const seenResponses = new Set<string>();

const routeFromResponse = (response: Notifications.NotificationResponse | null) => {
  if (!response) return null;
  const responseId = `${response.notification.request.identifier}:${response.actionIdentifier}`;
  if (seenResponses.has(responseId)) return null;
  seenResponses.add(responseId);
  const data = decodePushData(response.notification.request.content.data);
  dismissThread({ data });
  const route = redirectUrlToRoute(data && pushTargetUrl(data));
  if (!route) {
    if (data?.redirectUrl) Alert.alert(m.mobile_push_open_failed());
    return null;
  }
  return { responseId, route, organizationId: data?.organizationId ?? null };
};

export const usePushNotifications = () => {
  const pathname = usePathname();
  const { data: session } = auth.useSession();
  const organizationId = session?.session.activeOrganizationId ?? null;
  const [pending, setPending] = useState<PendingPushNavigation | null>(pushState.pendingNavigation);
  const switchingRef = useRef<string | null>(null);
  const navigatedRef = useRef<string | null>(null);

  const queueResponse = useCallback((response: Notifications.NotificationResponse | null) => {
    const target = routeFromResponse(response);
    if (!target) return;
    pushState.pendingNavigation = target;
    setPending(target);
  }, []);

  useEffect(() => {
    pushState.lastKnownPathname = pathname;
    return () => {
      pushState.lastKnownPathname = null;
    };
  }, [pathname]);

  useEffect(() => {
    pushState.lastKnownOrganizationId = organizationId;
    return () => {
      pushState.lastKnownOrganizationId = null;
    };
  }, [organizationId]);

  useEffect(() => {
    if (!(pending && organizationId)) return;
    if (pending.organizationId && pending.organizationId !== organizationId) {
      if (switchingRef.current === pending.responseId) return;
      switchingRef.current = pending.responseId;
      auth.organization
        .setActive({ organizationId: pending.organizationId })
        .then(({ error }) => {
          if (error) throw error;
        })
        .catch((error) => {
          Sentry.captureException(error);
          Alert.alert(m.mobile_push_open_failed());
          if (pushState.pendingNavigation?.responseId === pending.responseId)
            pushState.pendingNavigation = null;
          setPending((current) => (current?.responseId === pending.responseId ? null : current));
        });
      return;
    }
    if (navigatedRef.current === pending.responseId) return;
    navigatedRef.current = pending.responseId;
    if (pushState.pendingNavigation?.responseId === pending.responseId)
      pushState.pendingNavigation = null;
    setPending((current) => (current?.responseId === pending.responseId ? null : current));
    router.push(pending.route);
  }, [organizationId, pending]);

  useEffect(() => {
    syncPushToken().catch((error) => Sentry.captureException(error));
  }, []);

  useEffect(() => {
    if (!pushState.coldStartHandled) {
      pushState.coldStartHandled = true;
      Notifications.getLastNotificationResponseAsync()
        .then(async (response) => {
          await Notifications.clearLastNotificationResponseAsync();
          queueResponse(response);
        })
        .catch((error) => Sentry.captureException(error));
    }

    const subscription = Notifications.addNotificationResponseReceivedListener((response) => {
      void Notifications.clearLastNotificationResponseAsync().catch(Sentry.captureException);
      queueResponse(response);
    });
    return () => subscription.remove();
  }, [queueResponse]);

  useEffect(() => {
    clearAppBadge();

    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") {
        clearAppBadge();
        syncPushToken().catch((error) => Sentry.captureException(error));
      }
    });
    return () => subscription.remove();
  }, []);
};
