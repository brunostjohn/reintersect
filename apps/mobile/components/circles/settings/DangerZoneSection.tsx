import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { View } from "react-native";
import { SettingsButton } from "@/components/settings/SettingsButton";
import { SettingsRowDivider } from "@/components/settings/SettingsScaffold";

export interface DangerZoneSectionProps {
  canLeave: boolean;
  canManage: boolean;
  everyoneCircle: boolean;
  onLeave: () => void;
  onDelete: () => void;
}

interface DangerRowProps {
  title: string;
  description: string;
  actionLabel: string;
  onPress: () => void;
  testID: string;
}

const DangerRow = ({ title, description, actionLabel, onPress, testID }: DangerRowProps) => (
  <View className="flex-row items-center gap-4 px-4 py-4">
    <View className="min-w-0 flex-1">
      <Text className="font-medium text-sm">{title}</Text>
      <Text className="mt-px text-[13px] text-muted-foreground leading-[18px]">{description}</Text>
    </View>
    <SettingsButton
      testID={testID}
      label={actionLabel}
      accessibilityLabel={title}
      variant="secondary"
      size="sm"
      onPress={onPress}
    />
  </View>
);

export const DangerZoneSection = ({
  canLeave,
  canManage,
  everyoneCircle,
  onLeave,
  onDelete,
}: DangerZoneSectionProps) => {
  if (!(canLeave || canManage)) return null;

  return (
    <View className="mx-4 mt-12">
      <Text accessibilityRole="header" className="mb-2.5 font-semibold text-[13px]">
        {m.settings_circle_danger_zone_heading()}
      </Text>
      <View className="overflow-hidden rounded-xl border border-border">
        {canLeave ? (
          <DangerRow
            testID="circleSettingsLeave"
            title={m.circles_actions_leave_circle()}
            description={m.settings_circle_danger_zone_leave_description()}
            actionLabel={m.settings_circle_danger_zone_leave_action()}
            onPress={onLeave}
          />
        ) : null}
        {canLeave && canManage ? <SettingsRowDivider /> : null}
        {canManage && everyoneCircle ? (
          <Text
            testID="circleSettingsEveryoneNote"
            className="px-4 py-4 text-[13px] text-muted-foreground leading-[18px]"
          >
            {m.settings_circle_danger_zone_everyone_note()}
          </Text>
        ) : null}
        {canManage && !everyoneCircle ? (
          <DangerRow
            testID="circleSettingsDelete"
            title={m.settings_circle_danger_zone_delete_title()}
            description={m.settings_circle_danger_zone_delete_description()}
            actionLabel={m.settings_circle_danger_zone_delete_action()}
            onPress={onDelete}
          />
        ) : null}
      </View>
    </View>
  );
};
