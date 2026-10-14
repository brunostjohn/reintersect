import type { QueryResultType } from "@reintersect/database/zero";
import type { CallTeamRecord } from "@/components/calls/types";
import { m } from "@reintersect/copy/messages";
import { useQuery } from "@reintersect/database/zero/react";
import { Text } from "@reintersect/ui-react-native";
import { queries } from "@reintersect/zero";
import { Array, Duration, Option, Order, pipe } from "effect";
import { useRouter } from "expo-router";
import { Calendar } from "lucide-react-native";
import { Pressable, View } from "react-native";
import { CALL_JOIN_WINDOW_MS } from "@/components/calls/callCardState";
import { hostsMirrors, mirrorDetached } from "@/components/calls/callMirrorConnection";
import { joinCall } from "@/components/calls/joinCall";
import { useCallsEnabled } from "@/components/calls/useCallsEnabled";
import { useNow } from "@/components/calls/useNow";
import { useCircleConnectionState } from "@/components/connect/circleConnectionContext";
import { Icon } from "@/components/native/Icon";
import { haptics } from "@/lib/haptics";

const NOW_TICK_MS = Duration.toMillis(Duration.minutes(1));

type CircleMirror = QueryResultType<typeof queries.calls.mirrorsForTeam>[number];

type CircleCall = CallTeamRecord | CircleMirror;

const BY_START = Order.mapInput(Order.number, (call: CircleCall) => call.scheduledFor ?? 0);

const isLiveNow = ({ status, presentCount }: CircleCall) => status === "live" && presentCount > 0;

export interface CircleCallsPillProps {
  teamId: string;
  teamSlug: string;
}

export const CircleCallsPill = ({ teamId, teamSlug }: CircleCallsPillProps) => {
  const router = useRouter();
  const enabled = useCallsEnabled();
  const connection = useCircleConnectionState();
  const nowMs = useNow(NOW_TICK_MS);
  const [rows] = useQuery(enabled && queries.calls.forTeam({ teamId }));
  const [mirrorRows] = useQuery(
    enabled && hostsMirrors(connection.identity) && queries.calls.mirrorsForTeam({ teamId }),
  );
  const calls: readonly CircleCall[] = [...(rows ?? []), ...(mirrorRows ?? [])];
  const liveCall = rows?.find(isLiveNow);
  const liveMirror = mirrorRows?.find(isLiveNow);
  const live = liveCall ?? liveMirror;
  const liveDetached =
    liveCall === undefined &&
    liveMirror !== undefined &&
    mirrorDetached({ originPeerId: liveMirror.originPeerId, connection: connection.identity });
  const upcoming = pipe(
    calls,
    Array.filter(
      ({ status, scheduledFor }) =>
        status === "scheduled" &&
        scheduledFor !== null &&
        scheduledFor >= nowMs - CALL_JOIN_WINDOW_MS,
    ),
    Array.sort(BY_START),
  );
  const next = Option.getOrUndefined(Array.head(upcoming));

  if (live === undefined && next === undefined) return null;

  const label =
    live === undefined
      ? m.mobile_calls_upcoming_count({ count: upcoming.length })
      : m.calls_recap_upcoming_live_now({ count: live.presentCount });

  const open = () => {
    haptics.tap();
    if (live !== undefined && (!connection.writable || liveDetached)) {
      router.push(`/conversation/${live.postId}`);
      return;
    }
    if (live !== undefined && live.postId !== null) {
      void joinCall({ callId: live.id, postId: live.postId, source: "direct", teamSlug });
      return;
    }
    if (next !== undefined) router.push(`/conversation/${next.postId}`);
  };

  return (
    <Pressable
      testID="circleCallsPill"
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={open}
      className="min-h-11 justify-center self-start active:opacity-60"
    >
      <View
        className="min-h-7 flex-row items-center gap-1.5 rounded-full bg-muted px-3"
        style={{ borderCurve: "continuous" }}
      >
        {live === undefined ? (
          <Icon icon={Calendar} size={13} tone="label" />
        ) : (
          <View className="size-1.5 rounded-full bg-brand-600 dark:bg-brand-300" />
        )}
        <Text className="font-semibold text-footnote text-foreground tabular-nums">{label}</Text>
      </View>
    </Pressable>
  );
};
