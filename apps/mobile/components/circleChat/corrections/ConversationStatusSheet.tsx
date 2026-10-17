import type { StatusChip } from "@/components/chat/model/types";
import type { StatusMenuOption } from "./correctionOptions";
import { m } from "@reintersect/copy/messages";
import { useQuery } from "@reintersect/database/zero/react";
import { cn, Text } from "@reintersect/ui-react-native";
import { queries } from "@reintersect/zero";
import { Array } from "effect";
import { Check } from "lucide-react-native";
import { useState } from "react";
import { Pressable, View } from "react-native";
import { phaseLabel } from "@/components/chat/rows/statusChipLabel";
import { CircleStatusGlyph } from "@/components/circles/settings/CircleStatusGlyph";
import { FitSheetList } from "@/components/lists/FitSheetList";
import { GLASS_SHEET_GRABBER_CLEARANCE, GlassSheet } from "@/components/native/GlassSheet";
import { Icon } from "@/components/native/Icon";
import { SHEET_ACTION_SIZE, SheetHeader } from "@/components/native/SheetHeader";
import { haptics } from "@/lib/haptics";
import { statusMenuGroups, statusMenuValue } from "./correctionOptions";

const STATUS_ICON_SIZE = 16;

const CUSTOM_STATUS_INDENT = { marginLeft: 22 } as const;

const OPTION_ROW_HEIGHT = 44;

const LIST_PADDING = { paddingBottom: 16, paddingHorizontal: 8, paddingTop: 4 } as const;

const HEADER_RESERVE = GLASS_SHEET_GRABBER_CLEARANCE + SHEET_ACTION_SIZE + 24;

export interface ConversationStatusRequest {
  readonly key: number;
  readonly status: StatusChip;
  readonly hasDecision: boolean;
  readonly onSelect: (option: StatusMenuOption) => void;
}

interface StatusOptionRowProps {
  readonly option: StatusMenuOption;
  readonly checked: boolean;
  readonly onPress: () => void;
}

const StatusOptionRow = ({ option, checked, onPress }: StatusOptionRowProps) => {
  const label = option.label ?? phaseLabel(option.phase);

  return (
    <Pressable
      testID={`conversationStatus-${option.key}`}
      accessibilityRole="radio"
      accessibilityLabel={label}
      accessibilityState={{ checked }}
      onPress={onPress}
      className="min-h-11 flex-row items-center gap-2 rounded-lg px-3 py-2.5 active:bg-muted/50"
    >
      <View style={option.circleStatusId === null ? undefined : CUSTOM_STATUS_INDENT}>
        <CircleStatusGlyph phase={option.phase} icon={option.icon} size={STATUS_ICON_SIZE} />
      </View>
      <Text numberOfLines={1} className="min-w-0 flex-1 text-[16px] text-foreground leading-5">
        {label}
      </Text>
      <View className={cn(!checked && "opacity-0")}>
        <Icon icon={Check} size={STATUS_ICON_SIZE} tone="label" />
      </View>
    </Pressable>
  );
};

interface StatusBodyProps {
  readonly teamId: string;
  readonly request: ConversationStatusRequest;
  readonly onDismiss: () => void;
}

const StatusBody = ({ teamId, request, onDismiss }: StatusBodyProps) => {
  const [open, setOpen] = useState(true);
  const [statuses] = useQuery(queries.circleChat.statuses({ teamId }), { ttl: "1m" });
  const options = Array.flatMap(
    statusMenuGroups({ statuses, hasDecision: request.hasDecision }),
    (group) => group.options,
  );
  const value = statusMenuValue(request.status);
  const close = () => setOpen(false);

  const select = (option: StatusMenuOption) => {
    haptics.select();
    if (option.key !== value) request.onSelect(option);
    close();
  };

  return (
    <GlassSheet open={open} onClose={close} onDismiss={onDismiss} testID="conversationStatus">
      <SheetHeader
        title={m.circle_chat_machine_set_status()}
        cancel={{
          label: m.common_actions_cancel(),
          onPress: close,
          testID: "conversationStatusCancel",
        }}
      />
      <FitSheetList
        accessibilityRole="radiogroup"
        accessibilityLabel={m.circle_chat_machine_set_status()}
        data={options}
        extraData={value}
        estimate={
          LIST_PADDING.paddingTop + options.length * OPTION_ROW_HEIGHT + LIST_PADDING.paddingBottom
        }
        estimatedItemSize={OPTION_ROW_HEIGHT}
        reserved={HEADER_RESERVE}
        keyExtractor={(option) => option.key}
        contentContainerStyle={LIST_PADDING}
        renderItem={({ item }) => (
          <StatusOptionRow
            option={item}
            checked={item.key === value}
            onPress={() => select(item)}
          />
        )}
      />
    </GlassSheet>
  );
};

export interface ConversationStatusSheetProps {
  readonly teamId: string;
  readonly request: ConversationStatusRequest | null;
  readonly onDismiss: () => void;
}

export const ConversationStatusSheet = ({
  teamId,
  request,
  onDismiss,
}: ConversationStatusSheetProps) =>
  request === null ? null : (
    <StatusBody key={request.key} teamId={teamId} request={request} onDismiss={onDismiss} />
  );
