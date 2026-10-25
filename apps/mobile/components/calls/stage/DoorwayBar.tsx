import type { ReactNode } from "react";
import type { CallMediaChoice } from "@/components/calls/stage/types";
import { m } from "@reintersect/copy/messages";
import { Button, Text } from "@reintersect/ui-react-native";
import { Mic, MicOff, Video, VideoOff } from "lucide-react-native";
import { View } from "react-native";
import { DoorwayToggle } from "@/components/calls/stage/DoorwayPill";
import { openAppSettings } from "@/components/calls/stage/mediaPermissions";

const NOTICE_CARD =
  "min-h-11 max-w-md justify-center rounded-xl border border-border bg-elevated/90 px-3 py-2.5 shadow-lg";

const NOTICE_SHAPE = { borderCurve: "continuous" } as const;

export interface DoorwayBarProps {
  choice: CallMediaChoice | null;
  denied: boolean;
  joinFailed: boolean;
  bottomInset: number;
  onToggle: (kind: "mic" | "cam") => void;
  action: ReactNode;
}

export const DoorwayBar = ({
  choice,
  denied,
  joinFailed,
  bottomInset,
  onToggle,
  action,
}: DoorwayBarProps) => (
  <View className="items-center gap-3 px-3 pt-3" style={{ paddingBottom: bottomInset }}>
    {joinFailed ? (
      <View className={NOTICE_CARD} style={NOTICE_SHAPE}>
        <Text accessibilityRole="alert" className="text-[13px] text-foreground leading-[18px]">
          {m.calls_join_failed({ noun: "call" })}
        </Text>
      </View>
    ) : null}

    {denied ? (
      <View className={`${NOTICE_CARD} items-center pb-1`} style={NOTICE_SHAPE}>
        <Text className="text-center text-[13px] text-muted-foreground leading-[18px]">
          {m.mobile_calls_permission_hint()}
        </Text>
        <Button variant="ghost" size="sm" onPress={openAppSettings}>
          <Text>{m.mobile_calls_open_settings()}</Text>
        </Button>
      </View>
    ) : null}

    {choice === null ? (
      action
    ) : (
      <View
        accessibilityRole="toolbar"
        accessibilityLabel={m.calls_doorway_media_toolbar()}
        className="w-full max-w-md flex-row items-center gap-2"
      >
        <DoorwayToggle
          icon={choice.mic ? Mic : MicOff}
          label={
            choice.mic
              ? m.calls_doorway_microphone_turn_off()
              : m.calls_doorway_microphone_turn_on()
          }
          off={!choice.mic}
          onPress={() => onToggle("mic")}
        />
        <DoorwayToggle
          icon={choice.cam ? Video : VideoOff}
          label={choice.cam ? m.calls_doorway_camera_turn_off() : m.calls_doorway_camera_turn_on()}
          off={!choice.cam}
          onPress={() => onToggle("cam")}
        />
        <View className="min-w-0 flex-1 flex-row justify-end">{action}</View>
      </View>
    )}
  </View>
);
