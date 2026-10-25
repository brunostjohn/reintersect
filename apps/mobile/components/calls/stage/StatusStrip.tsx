import type { ReactNode } from "react";
import type { CallDisconnectReason, LiveCallSnapshot } from "@/components/calls/stage/types";
import type { CallNoun } from "@/components/calls/types";
import { m } from "@reintersect/copy/messages";
import { Text, THEME } from "@reintersect/ui-react-native";
import { EarOff } from "lucide-react-native";
import { ActivityIndicator, Pressable, View } from "react-native";
import { formatElapsed } from "@/components/calls/stage/stageText";
import { useNow } from "@/components/calls/useNow";
import { Icon } from "@/components/native/Icon";

const TICK_MS = 1000;
const WHITE = "#FFFFFF";

const terminalNotices = (noun: CallNoun): Partial<Record<CallDisconnectReason, string>> => ({
  duplicate_identity: m.mobile_calls_notice_duplicate_identity(),
  ended: m.calls_stage_notice_ended({ noun }),
  removed: m.calls_stage_notice_removed({ noun }),
});

const terminalNotice = ({ phase, disconnectReason }: LiveCallSnapshot, noun: CallNoun) => {
  const notices = terminalNotices(noun);

  if (phase === "ended") return notices.ended;
  if (phase !== "disconnected" || disconnectReason === null) return undefined;

  return notices[disconnectReason];
};

const Notice = ({ children }: { children: ReactNode }) => (
  <View
    accessibilityLiveRegion="polite"
    className="flex-row items-center gap-2 self-center rounded-full bg-white/15 px-3 py-1.5"
  >
    {children}
  </View>
);

const NoticeText = ({ children }: { children: string }) => (
  <Text className="text-footnote text-white">{children}</Text>
);

export interface StatusStripProps {
  noun: CallNoun;
  title: string;
  circleEmoji: string;
  snapshot: LiveCallSnapshot;
  offRecordLine: string | null;
  onRejoin: () => void;
}

export const StatusStrip = ({
  noun,
  title,
  circleEmoji,
  snapshot,
  offRecordLine,
  onRejoin,
}: StatusStripProps) => {
  const nowMs = useNow(TICK_MS);
  const { phase, disconnectReason, joinedAtMs } = snapshot;
  const live = phase === "connected" || phase === "reconnecting";
  const rejoining = phase === "connecting" && joinedAtMs !== null;
  const terminal = terminalNotice(snapshot, noun);
  const dropped =
    phase === "disconnected" &&
    terminal === undefined &&
    disconnectReason !== null &&
    disconnectReason !== "left";

  return (
    <View className="items-center gap-2 px-4 pb-2">
      <View className="items-center">
        <Text
          accessibilityRole="header"
          className="font-semibold text-subhead text-white"
          numberOfLines={1}
        >
          {circleEmoji === "" ? title : `${circleEmoji} ${title}`}
        </Text>
        {live && joinedAtMs !== null ? (
          <Text className="text-footnote text-white/60 tabular-nums">
            {formatElapsed(nowMs - joinedAtMs)}
          </Text>
        ) : null}
      </View>

      {live && offRecordLine !== null ? (
        <Notice>
          <Icon icon={EarOff} size={14} color={WHITE} />
          <NoticeText>{offRecordLine}</NoticeText>
        </Notice>
      ) : null}

      {phase === "reconnecting" || rejoining ? (
        <Notice>
          <ActivityIndicator size="small" color={WHITE} />
          <NoticeText>{m.calls_stage_notice_reconnecting()}</NoticeText>
        </Notice>
      ) : null}

      {dropped ? (
        <Notice>
          <NoticeText>{m.calls_stage_notice_disconnected()}</NoticeText>
          <Pressable accessibilityRole="button" hitSlop={12} onPress={onRejoin}>
            <Text className="font-semibold text-footnote" style={{ color: THEME.dark.primary }}>
              {m.calls_stage_rejoin()}
            </Text>
          </Pressable>
        </Notice>
      ) : null}

      {terminal === undefined ? null : (
        <Notice>
          <NoticeText>{terminal}</NoticeText>
        </Notice>
      )}
    </View>
  );
};
