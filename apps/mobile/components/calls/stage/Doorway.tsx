import type { CallMediaChoice } from "@/components/calls/stage/types";
import type { CallPerson } from "@/components/calls/types";
import { m } from "@reintersect/copy/messages";
import { Duration } from "effect";
import { ArrowLeft, Link, Phone } from "lucide-react-native";
import { useEffect, useState } from "react";
import { View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { isInJoinWindow } from "@/components/calls/callCardState";
import { DoorwayBackdrop } from "@/components/calls/stage/DoorwayBackdrop";
import { DoorwayBar } from "@/components/calls/stage/DoorwayBar";
import { DoorwayHeader } from "@/components/calls/stage/DoorwayHeader";
import { DoorwayPill } from "@/components/calls/stage/DoorwayPill";
import { useMediaPermissions } from "@/components/calls/stage/mediaPermissions";
import { presenceLine, startsLine } from "@/components/calls/stage/stageText";
import { usePreviewStream } from "@/components/calls/stage/usePreviewStream";
import { useNow } from "@/components/calls/useNow";

const NOW_TICK_MS = Duration.toMillis(Duration.seconds(15));
const BOTTOM_PADDING = 12;
const HEADER_CLEARANCE = 112;
const BAR_CLEARANCE = 84;

export interface DoorwayProps {
  emoji: string;
  title: string;
  subtitle: string | null;
  closed: boolean;
  scheduledFor: number | null;
  present: readonly CallPerson[];
  joining: boolean;
  joinFailed: boolean;
  notice?: string;
  onJoin?: (choice: CallMediaChoice) => void;
  onCopyLink?: () => void;
  onClose: () => void;
}

export const Doorway = ({
  emoji,
  title,
  subtitle,
  closed,
  scheduledFor,
  present,
  joining,
  joinFailed,
  notice,
  onJoin,
  onCopyLink,
  onClose,
}: DoorwayProps) => {
  const insets = useSafeAreaInsets();
  const nowMs = useNow(NOW_TICK_MS);
  const permissions = useMediaPermissions();
  const [choice, setChoice] = useState<CallMediaChoice>({ mic: true, cam: true });
  const tooEarly = !isInJoinWindow(scheduledFor, nowMs);
  const inert = closed || onJoin === undefined;
  const stream = usePreviewStream(
    !(inert || joining) && choice.cam && permissions.camera === "granted",
  );
  const denied =
    !inert &&
    ((choice.cam && permissions.camera === "denied") ||
      (choice.mic && permissions.microphone === "denied"));

  useEffect(() => {
    if (!inert && choice.cam && permissions.camera === "prompt") void permissions.ensure("camera");
  }, [inert, choice.cam, permissions.camera, permissions.ensure]);

  const toggle = (kind: "mic" | "cam") => {
    const next = !choice[kind];

    setChoice({ ...choice, [kind]: next });

    if (next) void permissions.ensure(kind === "mic" ? "microphone" : "camera");
  };

  const join = async () => {
    const mic = choice.mic && (await permissions.ensure("microphone"));
    const cam = choice.cam && (await permissions.ensure("camera"));

    onJoin?.({ mic, cam });
  };

  const line = () => {
    if (closed) return m.calls_doorway_ended({ noun: "call" });
    if (notice !== undefined) return notice;
    if (tooEarly && scheduledFor !== null) return startsLine(scheduledFor, nowMs);

    return presenceLine(present);
  };

  const action = () => {
    if (inert || (tooEarly && onCopyLink === undefined)) {
      return (
        <DoorwayPill
          tone="neutral"
          icon={ArrowLeft}
          label={m.calls_doorway_back_to_conversation()}
          onPress={onClose}
        />
      );
    }
    if (tooEarly && onCopyLink) {
      return (
        <DoorwayPill
          tone="neutral"
          icon={Link}
          label={m.common_actions_copy_link()}
          onPress={onCopyLink}
        />
      );
    }

    return (
      <DoorwayPill
        tone="join"
        grow
        testID="doorwayJoin"
        icon={Phone}
        label={joining ? m.calls_joining() : m.calls_doorway_join_now()}
        busy={joining}
        onPress={() => void join()}
      />
    );
  };

  return (
    <View className="flex-1 bg-background">
      <DoorwayBackdrop
        people={closed ? [] : present}
        emoji={emoji}
        title={title}
        subtitle={subtitle}
        stream={inert || !choice.cam ? null : stream}
        media={!inert}
        cameraOff={!inert && (!choice.cam || (stream === null && !joining))}
        top={insets.top + HEADER_CLEARANCE}
        bottom={insets.bottom + BAR_CLEARANCE}
      />

      <DoorwayHeader
        emoji={emoji}
        title={title}
        subtitle={subtitle}
        showTitle={!closed}
        people={present}
        line={line()}
        scrim={!closed}
        onClose={onClose}
      />

      <View className="flex-1" />

      <DoorwayBar
        choice={inert ? null : choice}
        denied={denied}
        joinFailed={joinFailed && !joining}
        bottomInset={insets.bottom + BOTTOM_PADDING}
        onToggle={toggle}
        action={action()}
      />
    </View>
  );
};
