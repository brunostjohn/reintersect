import type { LucideIcon } from "lucide-react-native";
import { m } from "@reintersect/copy/messages";
import { Mic, MicOff, Video, VideoOff } from "lucide-react-native";
import { ControlButton } from "@/components/calls/stage/ControlButton";
import { haptics } from "@/lib/haptics";

type MediaToggleKind = "mic" | "cam";

interface ToggleLook {
  readonly icon: LucideIcon;
  readonly label: string;
}

const LOOKS: Record<MediaToggleKind, Record<"on" | "off", ToggleLook>> = {
  mic: {
    on: { icon: Mic, label: m.calls_stage_microphone_turn_off() },
    off: { icon: MicOff, label: m.calls_stage_microphone_turn_on() },
  },
  cam: {
    on: { icon: Video, label: m.calls_stage_camera_turn_off() },
    off: { icon: VideoOff, label: m.calls_stage_camera_turn_on() },
  },
};

export interface MediaToggleProps {
  kind: MediaToggleKind;
  on: boolean;
  size?: number;
  onPress: () => void;
}

export const MediaToggle = ({ kind, on, size, onPress }: MediaToggleProps) => {
  const look = LOOKS[kind][on ? "on" : "off"];

  return (
    <ControlButton
      icon={look.icon}
      label={look.label}
      tone={on ? "glass" : "on"}
      size={size}
      onPress={() => {
        haptics.select();
        onPress();
      }}
    />
  );
};
