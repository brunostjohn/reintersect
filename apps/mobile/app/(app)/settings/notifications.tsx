import { m } from "@reintersect/copy/messages";
import { useQuery, useZero } from "@reintersect/database/zero/react";
import { Skeleton, Text } from "@reintersect/ui-react-native";
import { mutators, queries } from "@reintersect/zero";
import { captureException } from "@sentry/react-native";
import * as Notifications from "expo-notifications";
import { Bell, CircleCheck, TriangleAlert } from "lucide-react-native";
import { useCallback, useEffect, useState } from "react";
import { AppState, Linking, View } from "react-native";
import { Icon } from "@/components/native/Icon";
import { InsetGroup } from "@/components/native/InsetGroup";
import { GroupedSwitchRow } from "@/components/settings/GroupedRows";
import { SettingsButton } from "@/components/settings/SettingsButton";
import { SettingsMessageRow } from "@/components/settings/SettingsControls";
import { SettingsScaffold } from "@/components/settings/SettingsScaffold";
import { requestPushPermission } from "@/hooks/usePushNotifications";
import { useStatusColor } from "@/hooks/useStatusColor";
import { observeMutation } from "@/lib/optimisticMutation";
import { showToast } from "@/lib/toast";

const DndCallsRingRow = () => {
  const z = useZero();
  const [me, details] = useQuery(queries.people.meMember());

  const setEnabled = (enabled: boolean) =>
    void observeMutation(() =>
      z.mutate(mutators.member.setDndCallsRing({ enabled })),
    ).confirmed.then((ok) => {
      if (!ok) showToast({ kind: "error", title: m.member_status_dnd_calls_failed() });
    });

  if (me !== undefined) {
    return (
      <GroupedSwitchRow
        testID="settingsDndCallsRingSwitch"
        label={m.member_status_dnd_calls_label()}
        subtitle={m.member_status_dnd_calls_description()}
        value={me.dndCallsRing}
        onValueChange={setEnabled}
      />
    );
  }
  if (details.type === "error") {
    return (
      <SettingsMessageRow tone="destructive" title={m.common_feedback_settings_load_failed()} />
    );
  }

  return (
    <View className="min-h-14 flex-row items-center gap-4 px-4 py-3.5">
      <View className="min-w-0 flex-1">
        <Text className="font-medium text-sm">{m.member_status_dnd_calls_label()}</Text>
        <Text className="mt-px text-[13px] text-muted-foreground leading-[18px]">
          {m.member_status_dnd_calls_description()}
        </Text>
      </View>
      <Skeleton className="h-[31px] w-[51px] rounded-full" />
    </View>
  );
};

export default function NotificationSettingsScreen() {
  const [status, setStatus] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  const [checkFailed, setCheckFailed] = useState(false);

  const refresh = useCallback(async () => {
    setCheckFailed(false);
    try {
      const permission = await Notifications.getPermissionsAsync();
      setStatus(permission.status);
    } catch (error) {
      captureException(error);
      setCheckFailed(true);
    }
  }, []);

  useEffect(() => {
    void refresh();
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") void refresh();
    });
    return () => subscription.remove();
  }, [refresh]);

  const enable = async () => {
    setPending(true);
    setFailed(false);
    try {
      await requestPushPermission();
    } catch (error) {
      captureException(error);
      setFailed(true);
    } finally {
      await refresh();
      setPending(false);
    }
  };

  const openSettings = () => {
    Linking.openSettings().catch((error) => {
      captureException(error);
      setFailed(true);
    });
  };

  const enabled = status === "granted";
  const denied = status === "denied";
  const warning = denied || (checkFailed && status === null);
  const successColor = useStatusColor("success");
  const warningColor = useStatusColor("warning");
  const statusVisual = () => {
    if (enabled) return { color: successColor, icon: CircleCheck };
    if (warning) return { color: warningColor, icon: TriangleAlert };
    return { color: undefined, icon: Bell };
  };
  const visual = statusVisual();
  const statusTitle = () => {
    if (checkFailed && status === null) return m.mobile_push_sync_failed();
    if (status === null) return m.mobile_push_checking();
    if (enabled) return m.mobile_push_enabled();
    if (denied) return m.mobile_push_blocked();
    return m.mobile_push_disabled();
  };
  const statusDescription = () => {
    if (checkFailed && status === null) return m.mobile_push_settings_description();
    if (enabled) return m.mobile_push_enabled_description();
    if (denied) return m.mobile_push_blocked_description();
    return m.mobile_push_disabled_description();
  };

  const actionLabel =
    status === "undetermined" ? m.common_actions_enable() : m.mobile_push_open_device_settings();

  return (
    <SettingsScaffold testID="settingsNotificationsScreen" title={m.common_labels_notifications()}>
      <View className="mx-4 mt-6 flex-row gap-3.5 rounded-xl border border-border p-4">
        <View className="size-10 items-center justify-center rounded-full bg-muted">
          <Icon icon={visual.icon} size={20} color={visual.color} tone="label" />
        </View>
        <View className="min-w-0 flex-1 pt-0.5">
          <Text className="font-medium text-base leading-6">{statusTitle()}</Text>
          <Text className="mt-0.5 text-muted-foreground text-sm leading-5">
            {statusDescription()}
          </Text>
          {status === null && !checkFailed ? null : (
            <View className="mt-3.5 flex-row flex-wrap gap-2">
              {status === null ? null : (
                <SettingsButton
                  testID="notificationPermissionAction"
                  label={actionLabel}
                  size="sm"
                  variant={status === "undetermined" ? "default" : "outline"}
                  pending={pending}
                  onPress={() => {
                    if (status === "undetermined") {
                      void enable();
                    } else {
                      openSettings();
                    }
                  }}
                />
              )}
              {checkFailed ? (
                <SettingsButton
                  label={m.common_actions_retry()}
                  size="sm"
                  onPress={() => void refresh()}
                />
              ) : null}
            </View>
          )}
        </View>
      </View>
      {failed || (checkFailed && status !== null) ? (
        <Text className="mx-4 mt-3 text-destructive text-sm">{m.mobile_push_sync_failed()}</Text>
      ) : null}
      <InsetGroup header={m.member_status_presence_dnd()} testID="settingsDndCallsSetting">
        <DndCallsRingRow />
      </InsetGroup>
    </SettingsScaffold>
  );
}
