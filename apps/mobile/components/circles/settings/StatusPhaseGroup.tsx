import type { CircleStatusIcon, ConversationPhase } from "@reintersect/effect/schema";
import type { StatusIconPickRequest } from "@/components/circles/settings/StatusIconPickerSheet";
import type { CircleStatusSource, NewCircleStatus } from "@/components/circles/settings/statusSet";
import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { Plus } from "lucide-react-native";
import { useState } from "react";
import { Pressable, View } from "react-native";
import { phaseLabel } from "@/components/chat/rows/statusChipLabel";
import { CircleStatusGlyph } from "@/components/circles/settings/CircleStatusGlyph";
import { CircleStatusRow } from "@/components/circles/settings/CircleStatusRow";
import { NewStatusEditor } from "@/components/circles/settings/NewStatusEditor";
import { Icon } from "@/components/native/Icon";

export interface StatusPhaseGroupProps {
  phase: ConversationPhase;
  statuses: ReadonlyArray<CircleStatusSource>;
  canRemove: boolean;
  canCreate: boolean;
  takenLabels: ReadonlyArray<string>;
  onRename: (status: CircleStatusSource, label: string) => void;
  onIcon: (status: CircleStatusSource, icon: CircleStatusIcon | null) => void;
  onRemove: (status: CircleStatusSource) => void;
  onCreate: (status: NewCircleStatus) => void;
  onPickIcon: (request: StatusIconPickRequest) => void;
}

export const StatusPhaseGroup = ({
  phase,
  statuses,
  canRemove,
  canCreate,
  takenLabels,
  onRename,
  onIcon,
  onRemove,
  onCreate,
  onPickIcon,
}: StatusPhaseGroupProps) => {
  const [creating, setCreating] = useState(false);
  const label = phaseLabel(phase);

  return (
    <View className="px-4 py-3.5" testID={`statusPhase-${phase}`}>
      <View className="flex-row items-center gap-3">
        <View
          className="size-9 shrink-0 items-center justify-center"
          importantForAccessibility="no"
        >
          <CircleStatusGlyph phase={phase} icon={null} size={20} />
        </View>
        <View className="min-w-0 flex-1">
          <Text className="font-medium text-sm">{label}</Text>
          <Text className="mt-px text-[13px] text-muted-foreground leading-[18px]">
            {m.circle_chat_settings_phase_description({ phase })}
          </Text>
        </View>
      </View>

      {statuses.length > 0 || canCreate ? (
        <View className="gap-0.5 pt-2 pl-12">
          {statuses.length > 0 ? (
            <View
              accessibilityLabel={m.circle_chat_settings_phase_statuses({ phase: label })}
              className="gap-0.5"
            >
              {statuses.map((status) => (
                <CircleStatusRow
                  key={status.id}
                  status={status}
                  canRemove={canRemove}
                  onRename={(next) => onRename(status, next)}
                  onPickIcon={() =>
                    onPickIcon({
                      phase: status.phase,
                      icon: status.icon,
                      onSelect: (icon) => onIcon(status, icon),
                    })
                  }
                  onRemove={() => onRemove(status)}
                />
              ))}
            </View>
          ) : null}

          {canCreate && creating ? (
            <NewStatusEditor
              phase={phase}
              takenLabels={takenLabels}
              onPickIcon={onPickIcon}
              onCreate={(status) => {
                onCreate(status);
                setCreating(false);
              }}
              onCancel={() => setCreating(false)}
            />
          ) : null}
          {canCreate && !creating ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={m.circle_chat_settings_status_new_in({ phase: label })}
              onPress={() => setCreating(true)}
              className="h-10 flex-row items-center gap-2 rounded-md pr-2 active:bg-muted/50"
              testID={`newStatus-${phase}`}
            >
              <View className="size-7 shrink-0 items-center justify-center">
                <Icon icon={Plus} size={14} tone="secondary" />
              </View>
              <Text className="pl-[9px] text-[13px] text-muted-foreground">
                {m.circle_chat_settings_status_new()}
              </Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
    </View>
  );
};
