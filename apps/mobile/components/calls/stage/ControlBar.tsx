import type { CallEndControl, CallParticipantView } from "@/components/calls/stage/types";
import type { CallNoun } from "@/components/calls/types";
import { AudioSession } from "@livekit/react-native";
import { m } from "@reintersect/copy/messages";
import { PhoneOff, SwitchCamera, Users, Volume2 } from "lucide-react-native";
import { Platform, useWindowDimensions, View } from "react-native";
import { CONTROL_SIZE, ControlButton } from "@/components/calls/stage/ControlButton";
import { MediaToggle } from "@/components/calls/stage/MediaToggle";
import { NativeDropdown } from "@/components/menus/NativeDropdown";
import { haptics } from "@/lib/haptics";

const GAP = 8;
const GUTTER = 16;
const FIXED_LIVE_CONTROLS = 4;

const AUDIO_ROUTE_SUPPORTED = Platform.OS === "ios";

interface LeaveControlProps {
  noun: CallNoun;
  end: CallEndControl;
  size: number;
  onLeave: () => void;
  onEnd: () => void;
}

const LeaveControl = ({ noun, end, size, onLeave, onEnd }: LeaveControlProps) => {
  if (!end.offered) {
    return (
      <ControlButton
        icon={PhoneOff}
        label={m.calls_stage_leave()}
        tone="destructive"
        size={size}
        onPress={() => {
          haptics.press();
          onLeave();
        }}
      />
    );
  }

  return (
    <NativeDropdown
      label={m.calls_stage_leave_options()}
      items={[
        {
          label: m.calls_stage_leave(),
          icon: "log-out",
          onPress: onLeave,
        },
        {
          label:
            end.primary && end.alone
              ? m.calls_stage_end_call({ noun })
              : m.calls_stage_end_for_everyone(),
          icon: "phone-off",
          destructive: true,
          onPress: onEnd,
        },
      ]}
    >
      <ControlButton
        icon={PhoneOff}
        label={m.calls_stage_leave_options()}
        tone="destructive"
        size={size}
      />
    </NativeDropdown>
  );
};

interface LiveControlsProps {
  noun: CallNoun;
  local: CallParticipantView | undefined;
  size: number;
  onToggleMic: () => void;
  onToggleCamera: () => void;
  onFlipCamera: () => void;
  onOpenPeople: () => void;
}

const LiveControls = ({
  noun,
  local,
  size,
  onToggleMic,
  onToggleCamera,
  onFlipCamera,
  onOpenPeople,
}: LiveControlsProps) => {
  const camOn = (local?.camera ?? null) !== null;

  return (
    <>
      <MediaToggle kind="mic" on={local?.micEnabled ?? false} size={size} onPress={onToggleMic} />
      <MediaToggle kind="cam" on={camOn} size={size} onPress={onToggleCamera} />
      {camOn ? (
        <ControlButton
          icon={SwitchCamera}
          label={m.calls_stage_flip_camera()}
          size={size}
          onPress={() => {
            haptics.select();
            onFlipCamera();
          }}
        />
      ) : null}
      {AUDIO_ROUTE_SUPPORTED ? (
        <ControlButton
          icon={Volume2}
          label={m.calls_stage_speaker()}
          size={size}
          onPress={() => void AudioSession.showAudioRoutePicker()}
        />
      ) : null}
      <ControlButton
        icon={Users}
        label={m.calls_panel_people_label({ noun })}
        size={size}
        onPress={onOpenPeople}
      />
    </>
  );
};

export interface ControlBarProps
  extends Omit<LiveControlsProps, "size">,
    Omit<LeaveControlProps, "size"> {
  live: boolean;
}

export const ControlBar = ({ noun, live, end, onLeave, onEnd, ...controls }: ControlBarProps) => {
  const { width } = useWindowDimensions();
  const camOn = (controls.local?.camera ?? null) !== null;
  const count = live ? FIXED_LIVE_CONTROLS + Number(camOn) + Number(AUDIO_ROUTE_SUPPORTED) : 1;
  const size = Math.min(CONTROL_SIZE, (width - GUTTER * 2 - GAP * (count - 1)) / count);

  return (
    <View
      accessibilityRole="toolbar"
      accessibilityLabel={m.calls_stage_controls_label({ noun })}
      className="flex-row items-center justify-center"
      style={{ columnGap: GAP, paddingHorizontal: GUTTER }}
    >
      {live ? <LiveControls {...controls} noun={noun} size={size} /> : null}
      <LeaveControl noun={noun} end={end} size={size} onLeave={onLeave} onEnd={onEnd} />
    </View>
  );
};
