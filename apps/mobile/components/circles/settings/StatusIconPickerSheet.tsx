import type { CircleStatusIcon, ConversationPhase } from "@reintersect/effect/schema";
import { m } from "@reintersect/copy/messages";
import { CIRCLE_STATUS_ICONS } from "@reintersect/effect/schema";
import { cn, Text } from "@reintersect/ui-react-native";
import { useState } from "react";
import { Pressable, View } from "react-native";
import { phaseLabel } from "@/components/chat/rows/statusChipLabel";
import { STATUS_ICONS } from "@/components/chat/rows/statusVisuals";
import { CircleStatusGlyph } from "@/components/circles/settings/CircleStatusGlyph";
import {
  STATUS_ICON_LABELS,
  statusIconChoice,
} from "@/components/circles/settings/statusIconLabels";
import { GlassSheet } from "@/components/native/GlassSheet";
import { Icon } from "@/components/native/Icon";
import { haptics } from "@/lib/haptics";

const TILE_SIZE = 40;

export interface StatusIconPickRequest {
  readonly phase: ConversationPhase;
  readonly icon: string | null;
  readonly onSelect: (icon: CircleStatusIcon | null) => void;
}

interface StatusIconGridProps {
  request: StatusIconPickRequest;
  onChoose: (icon: CircleStatusIcon | null) => void;
}

const StatusIconGrid = ({ request, onChoose }: StatusIconGridProps) => {
  const selected = statusIconChoice(request.icon);

  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel={m.circle_chat_settings_icon_picker()}
      className="px-3 pb-4"
      testID="statusIconPicker"
    >
      <Pressable
        accessibilityRole="radio"
        accessibilityState={{ checked: selected === null }}
        onPress={() => onChoose(null)}
        className={cn(
          "h-10 flex-row items-center gap-2 rounded-lg px-2 active:bg-muted/50",
          selected === null && "bg-muted",
        )}
      >
        <CircleStatusGlyph phase={request.phase} icon={null} />
        <Text className="text-[13px] text-foreground">
          {m.circle_chat_settings_icon_phase({ phase: phaseLabel(request.phase) })}
        </Text>
      </Pressable>
      <View className="mx-1 my-2 h-px bg-border" />
      <View className="flex-row flex-wrap justify-center gap-0.5">
        {CIRCLE_STATUS_ICONS.map((name) => (
          <Pressable
            key={name}
            accessibilityRole="radio"
            accessibilityLabel={STATUS_ICON_LABELS[name]()}
            accessibilityState={{ checked: selected === name }}
            onPress={() => onChoose(name)}
            className={cn(
              "items-center justify-center rounded-lg active:bg-muted/50",
              selected === name && "bg-muted",
            )}
            style={{ height: TILE_SIZE, width: TILE_SIZE }}
          >
            <Icon
              icon={STATUS_ICONS[name]}
              size={18}
              tone={selected === name ? "label" : "secondary"}
            />
          </Pressable>
        ))}
      </View>
    </View>
  );
};

export interface StatusIconButtonProps {
  phase: ConversationPhase;
  icon: string | null;
  label: string;
  disabled?: boolean;
  onPress: () => void;
}

export const StatusIconButton = ({
  phase,
  icon,
  label,
  disabled = false,
  onPress,
}: StatusIconButtonProps) => (
  <Pressable
    accessibilityRole="button"
    accessibilityLabel={m.circle_chat_settings_icon_change({ label })}
    disabled={disabled}
    hitSlop={6}
    onPress={onPress}
    className="size-7 shrink-0 items-center justify-center rounded-md active:bg-muted"
    testID="statusIconTrigger"
  >
    <CircleStatusGlyph phase={phase} icon={icon} />
  </Pressable>
);

export const useStatusIconPicker = () => {
  const [request, setRequest] = useState<StatusIconPickRequest | null>(null);
  const [open, setOpen] = useState(false);

  const pick = (next: StatusIconPickRequest) => {
    setRequest(next);
    setOpen(true);
  };

  const choose = (icon: CircleStatusIcon | null) => {
    haptics.select();
    setOpen(false);
    if (request !== null && icon !== statusIconChoice(request.icon)) request.onSelect(icon);
  };

  const sheet =
    request === null ? null : (
      <GlassSheet
        open={open}
        onClose={() => setOpen(false)}
        onDismiss={() => setRequest(null)}
        testID="statusIconPickerSheet"
      >
        <StatusIconGrid request={request} onChoose={choose} />
      </GlassSheet>
    );

  return { pick, sheet };
};
