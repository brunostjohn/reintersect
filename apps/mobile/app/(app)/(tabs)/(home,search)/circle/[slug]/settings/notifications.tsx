import { createId } from "@paralleldrive/cuid2";
import { m } from "@reintersect/copy/messages";
import { useQuery, useZero } from "@reintersect/database/zero/react";
import { mutators, queries } from "@reintersect/zero";
import { useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { CircleNotificationStreams } from "@/components/circles/settings/CircleNotificationStreams";
import {
  CIRCLE_NOT_FOUND_MESSAGE,
  useCircleSettings,
} from "@/components/circles/settings/useCircleSettings";
import { NotFoundState } from "@/components/NotFoundState";
import { InsetGroup } from "@/components/native/InsetGroup";
import {
  GroupedCheckRow,
  GroupedMessage,
  GroupedSwitchRow,
} from "@/components/settings/GroupedRows";
import { SettingsScaffold } from "@/components/settings/SettingsScaffold";
import { runMutation } from "@/lib/runMutation";

const MUTE_SWITCH_KEY = "mute";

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
  const [pending, setPending] = useState(false);
  const [switchOverrides, setSwitchOverrides] = useState<ReadonlyMap<string, boolean>>(new Map());
  const mutedUntil = membership?.notificationsMutedUntil ?? null;

  useEffect(() => {
    if (mutedUntil === null || mutedUntil <= Date.now()) return;
    const timeout = setTimeout(() => setClock(Date.now()), mutedUntil - Date.now());
    return () => clearTimeout(timeout);
  }, [mutedUntil]);

  const muted =
    membership?.notificationsMutedAt != null && (mutedUntil === null || mutedUntil > clock);
  const selectedMode = membership?.notificationMode === "all" ? "all" : "relevant";

  const update = (result: ReturnType<typeof z.mutate>) => {
    setPending(true);
    runMutation(result);
    const settle = () => {
      setPending(false);
      setSwitchOverrides(new Map());
    };
    void result.server.then(settle, settle);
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
          <InsetGroup header={m.settings_circle_notifications_mode_heading()}>
            {MODES.map((mode, index) => (
              <GroupedCheckRow
                key={mode.value}
                title={mode.title}
                subtitle={mode.description}
                selected={selectedMode === mode.value}
                disabled={pending}
                separator={index < MODES.length - 1}
                onPress={() => {
                  if (pending) return;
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
          <InsetGroup
            footer={
              (switchOverrides.get(MUTE_SWITCH_KEY) ?? muted)
                ? m.notification_mute_until_turned_on()
                : m.settings_circle_notifications_mute_description()
            }
          >
            <GroupedSwitchRow
              testID="circleMuteSwitch"
              label={m.settings_circle_notifications_mute_title()}
              value={switchOverrides.get(MUTE_SWITCH_KEY) ?? muted}
              disabled={pending}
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
            pending={pending}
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
