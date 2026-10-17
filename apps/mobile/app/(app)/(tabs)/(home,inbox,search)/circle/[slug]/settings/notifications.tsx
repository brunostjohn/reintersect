import { createId } from "@paralleldrive/cuid2";
import { m } from "@reintersect/copy/messages";
import { useQuery, useZero } from "@reintersect/database/zero/react";
import { isNotificationMuteActive } from "@reintersect/effect/schema";
import { mutators, queries } from "@reintersect/zero";
import { useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { CircleNotificationModes } from "@/components/circles/settings/ChatNotificationModeSection";
import { CircleNotificationStreams } from "@/components/circles/settings/CircleNotificationStreams";
import {
  CIRCLE_NOT_FOUND_MESSAGE,
  useCircleSettings,
} from "@/components/circles/settings/useCircleSettings";
import { NotFoundState } from "@/components/NotFoundState";
import { InsetGroup } from "@/components/native/InsetGroup";
import { describeNotificationMute } from "@/components/notifications/notificationMute";
import {
  GroupedCheckRow,
  GroupedMessage,
  GroupedSwitchRow,
} from "@/components/settings/GroupedRows";
import { SettingsScaffold } from "@/components/settings/SettingsScaffold";
import { runMutation } from "@/lib/runMutation";

const MUTE_SWITCH_KEY = "mute";

const MUTE_TIMER_MAX_MS = 2_147_483_647;

const MODES = [
  {
    value: "all",
    title: m.circles_notification_mode_all_title(),
    description: m.circles_notification_mode_all_description(),
  },
  {
    value: "relevant",
    title: m.circles_notification_mode_relevant_title(),
    description: m.circles_notification_mode_relevant_description(),
  },
] as const;

export default function CircleNotificationSettingsScreen() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const z = useZero();
  const { circle, notFound } = useCircleSettings(slug);
  const [membership, membershipDetails] = useQuery(queries.circles.meMember({ teamSlug: slug }));
  const [streams, streamsDetails] = useQuery(
    circle && queries.appStreams.forCircle({ teamId: circle.id }),
  );
  const [clock, setClock] = useState(Date.now());
  const [switchOverrides, setSwitchOverrides] = useState<ReadonlyMap<string, boolean>>(new Map());
  const mutedAt = membership?.notificationsMutedAt ?? null;
  const mutedUntil = membership?.notificationsMutedUntil ?? null;

  useEffect(() => {
    if (mutedUntil === null || mutedUntil <= clock) return;
    const timeout = setTimeout(
      () => setClock(Date.now()),
      Math.min(MUTE_TIMER_MAX_MS, mutedUntil - Date.now()),
    );
    return () => clearTimeout(timeout);
  }, [mutedUntil, clock]);

  const muted = isNotificationMuteActive(membership, clock);
  const mutedFooter = muted
    ? describeNotificationMute({ mutedAt, mutedUntil })
    : m.notification_mute_until_turned_on();
  const selectedMode = membership?.notificationMode === "all" ? "all" : "relevant";

  const update = (result: ReturnType<typeof z.mutate>) => {
    runMutation(result);
    const settle = () => setSwitchOverrides(new Map());
    void result.client.then(settle, settle);
  };

  const flipSwitch = (key: string, next: boolean, result: () => ReturnType<typeof z.mutate>) => {
    setSwitchOverrides((current) => new Map(current).set(key, next));
    update(result());
  };

  return (
    <SettingsScaffold
      testID="circleNotificationSettingsScreen"
      title={m.common_labels_notifications()}
    >
      {notFound ? <NotFoundState message={CIRCLE_NOT_FOUND_MESSAGE} /> : null}
      {membershipDetails.type === "error" ? (
        <GroupedMessage>{m.settings_circle_notifications_load_failed()}</GroupedMessage>
      ) : null}
      {streamsDetails.type === "error" ? (
        <GroupedMessage>{m.circles_apps_load_failed()}</GroupedMessage>
      ) : null}
      {circle && membership ? (
        <>
          <CircleNotificationModes
            teamId={circle.id}
            legacy={
              <InsetGroup header={m.settings_circle_notifications_mode_heading()}>
                {MODES.map((mode, index) => (
                  <GroupedCheckRow
                    key={mode.value}
                    title={mode.title}
                    subtitle={mode.description}
                    selected={selectedMode === mode.value}
                    separator={index < MODES.length - 1}
                    onPress={() => {
                      update(
                        z.mutate(
                          mutators.teamMember.setNotificationMode({
                            teamSlug: slug,
                            notificationMode: mode.value,
                          }),
                        ),
                      );
                    }}
                  />
                ))}
              </InsetGroup>
            }
          />
          <InsetGroup
            footer={
              (switchOverrides.get(MUTE_SWITCH_KEY) ?? muted)
                ? mutedFooter
                : m.settings_circle_notifications_mute_description()
            }
          >
            <GroupedSwitchRow
              testID="circleMuteSwitch"
              label={m.settings_circle_notifications_mute_title()}
              value={switchOverrides.get(MUTE_SWITCH_KEY) ?? muted}
              onValueChange={(next) =>
                flipSwitch(MUTE_SWITCH_KEY, next, () =>
                  z.mutate(
                    mutators.teamMember.setNotificationMute({
                      teamSlug: slug,
                      preset: next ? "indefinite" : null,
                    }),
                  ),
                )
              }
            />
          </InsetGroup>
          <CircleNotificationStreams
            streams={streams ?? []}
            overrides={switchOverrides}
            onToggle={(appStreamId, subscribed) =>
              flipSwitch(appStreamId, subscribed, () =>
                z.mutate(
                  (subscribed ? mutators.appStream.subscribe : mutators.appStream.unsubscribe)({
                    appStreamId,
                    id: createId(),
                  }),
                ),
              )
            }
          />
        </>
      ) : null}
    </SettingsScaffold>
  );
}
