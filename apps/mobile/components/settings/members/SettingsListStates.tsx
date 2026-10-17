import { m } from "@reintersect/copy/messages";
import { cn, Skeleton, Text } from "@reintersect/ui-react-native";
import { CircleAlert } from "lucide-react-native";
import { View } from "react-native";
import { Icon } from "@/components/native/Icon";
import { SettingsButton } from "@/components/settings/SettingsButton";

const NAME_WIDTHS = ["w-28", "w-36", "w-24", "w-32", "w-40", "w-28"];
const META_WIDTHS = ["w-48", "w-40", "w-56", "w-44", "w-36", "w-52"];

export interface SettingsListMessageProps {
  title: string;
  body?: string;
  action?: string;
  onAction?: () => void;
}

export const SettingsListMessage = ({
  title,
  body,
  action,
  onAction,
}: SettingsListMessageProps) => (
  <View className="items-center gap-1 px-6 py-12">
    <Text className="text-center font-medium text-foreground text-sm">{title}</Text>
    {body ? (
      <Text className="max-w-[300px] text-center text-[13px] text-muted-foreground leading-5">
        {body}
      </Text>
    ) : null}
    {action && onAction ? (
      <SettingsButton label={action} size="sm" className="mt-3" onPress={onAction} />
    ) : null}
  </View>
);

export interface SettingsListEmptyProps {
  title: string;
  body: string;
}

export const SettingsListEmpty = ({ title, body }: SettingsListEmptyProps) => (
  <View className="mx-4 rounded-xl border border-muted-foreground/30 border-dashed px-4 py-8">
    <Text className="text-center font-medium text-sm">{title}</Text>
    <Text className="mt-1 text-center text-[13px] text-muted-foreground leading-[18px]">
      {body}
    </Text>
  </View>
);

export interface SettingsListErrorRowProps {
  message: string;
  onRetry: () => void;
}

export const SettingsListErrorRow = ({ message, onRetry }: SettingsListErrorRowProps) => (
  <View accessibilityRole="alert" className="flex-row items-center gap-3 px-4 py-3">
    <Icon icon={CircleAlert} size={16} tone="destructive" />
    <Text className="min-w-0 flex-1 text-[13px] text-muted-foreground leading-[18px]">
      {message}
    </Text>
    <SettingsButton label={m.common_actions_try_again()} size="sm" onPress={onRetry} />
  </View>
);

export interface SettingsRowSkeletonProps {
  index: number;
  label: string;
  round?: boolean;
}

export const SettingsListRowSkeleton = ({
  index,
  label,
  round = true,
}: SettingsRowSkeletonProps) => (
  <View
    accessible
    accessibilityLabel={label}
    accessibilityState={{ busy: true }}
    className="flex-row items-center gap-3 px-4 py-3"
  >
    <Skeleton className={cn("size-8", round ? "rounded-full" : "rounded-md")} />
    <View className="h-10 min-w-0 flex-1 justify-center gap-1.5">
      <Skeleton className={cn("h-3.5 max-w-full rounded-md", NAME_WIDTHS[index % 6])} />
      <Skeleton className={cn("h-3 max-w-full rounded-md", META_WIDTHS[index % 6])} />
    </View>
    <Skeleton className="size-8 rounded-md" />
  </View>
);
