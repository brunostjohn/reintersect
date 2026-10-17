import { m } from "@reintersect/copy/messages";
import { Skeleton } from "@reintersect/ui-react-native";
import { View } from "react-native";
import { SettingsCard, SettingsRowDivider } from "@/components/settings/SettingsScaffold";

interface FieldSkeletonProps {
  hint: boolean;
}

const FieldSkeleton = ({ hint }: FieldSkeletonProps) => (
  <View className="min-w-0">
    <Skeleton className="h-3.5 w-20" />
    <Skeleton className="mt-1.5 h-11 w-full rounded-md" />
    <View className="min-h-6 justify-center pt-1">
      {hint ? <Skeleton className="h-3 w-56 max-w-full" /> : null}
    </View>
  </View>
);

export const ProfileSettingsSkeleton = () => (
  <View
    accessible
    accessibilityLabel={m.common_status_loading()}
    accessibilityState={{ busy: true }}
  >
    <Skeleton className="mx-4 mt-8 mb-3 h-4 w-12" />
    <SettingsCard>
      <View className="flex-row items-center gap-4 p-4">
        <Skeleton className="size-14 shrink-0 rounded-full" />
        <View className="min-w-0 flex-1 gap-2">
          <Skeleton className="h-3.5 w-28" />
          <Skeleton className="h-3 w-40 max-w-full" />
        </View>
        <Skeleton className="h-8 w-20 shrink-0 rounded-md" />
      </View>
      <SettingsRowDivider />
      <View className="gap-3 px-4 pt-3 pb-2">
        <FieldSkeleton hint={false} />
        <FieldSkeleton hint={false} />
      </View>
    </SettingsCard>
    <Skeleton className="mx-4 mt-8 mb-3 h-4 w-36" />
    <SettingsCard>
      <View className="px-4 pt-3 pb-2">
        <FieldSkeleton hint />
      </View>
    </SettingsCard>
  </View>
);
