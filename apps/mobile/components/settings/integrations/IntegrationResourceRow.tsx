import { Text } from "@reintersect/ui-react-native";
import { ActivityIndicator, View } from "react-native";
import { GroupedSeparator, GroupedSwitchRow } from "@/components/settings/GroupedRows";
import { SettingsItem } from "@/components/settings/SettingsItem";

export interface IntegrationCommentBack {
  label: string;
  value: boolean;
  disabled?: boolean;
  onChange: (value: boolean) => void;
}

export interface IntegrationResourceRowProps {
  name: string;
  subtitle?: string;
  linked: boolean;
  disabled?: boolean;
  onLinkedChange: (linked: boolean) => void;
  commentBack?: IntegrationCommentBack;
  separator: boolean;
}

export const IntegrationResourceRow = ({
  name,
  subtitle,
  linked,
  disabled = false,
  onLinkedChange,
  commentBack,
  separator,
}: IntegrationResourceRowProps) => (
  <View>
    <GroupedSwitchRow
      label={name}
      subtitle={subtitle}
      value={linked}
      disabled={disabled}
      onValueChange={onLinkedChange}
      separator={commentBack !== undefined || separator}
    />
    {commentBack === undefined ? null : (
      <View className="pl-4">
        <GroupedSwitchRow
          label={commentBack.label}
          value={commentBack.value}
          disabled={commentBack.disabled}
          onValueChange={commentBack.onChange}
          separator={separator}
        />
      </View>
    )}
  </View>
);

export const IntegrationLoadingRow = () => (
  <View className="min-h-11 items-center justify-center">
    <ActivityIndicator />
  </View>
);

export const IntegrationNoteRow = ({ children }: { children: string }) => (
  <View className="px-4 py-3.5">
    <Text className="text-[13px] text-muted-foreground leading-[18px]">{children}</Text>
  </View>
);

export interface IntegrationRetryRowsProps {
  message: string;
  retryLabel: string;
  onRetry: () => void;
}

export const IntegrationRetryRows = ({
  message,
  retryLabel,
  onRetry,
}: IntegrationRetryRowsProps) => (
  <>
    <View className="px-4 py-3.5">
      <Text className="text-[13px] text-destructive leading-[18px]">{message}</Text>
      <GroupedSeparator />
    </View>
    <SettingsItem title={retryLabel} tone="label" separator={false} onPress={onRetry} />
  </>
);
