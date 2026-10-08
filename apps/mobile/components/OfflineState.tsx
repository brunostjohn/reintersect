import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { WifiOff } from "lucide-react-native";
import { View } from "react-native";
import { EmptyState } from "@/components/EmptyState";
import { Icon } from "@/components/native/Icon";

export interface OfflineStateProps {
  message?: string;
}

export const OfflineState = ({
  message = m.mobile_components_offlinestate_check_your_connection_we_ll(),
}: OfflineStateProps) => (
  <EmptyState
    testID="offlineState"
    icon={WifiOff}
    message={m.mobile_components_offlinestate_you_re_offline()}
    detail={message}
  />
);

export const OfflineBanner = () => (
  <View
    testID="offlineBanner"
    className="flex-row items-center justify-center gap-1.5 bg-muted px-4 py-1.5"
  >
    <Icon icon={WifiOff} size={13} tone="secondary" />
    <Text className="text-footnote text-muted-foreground">
      {m.mobile_components_offlinestate_you_re_offline_showing_cached()}
    </Text>
  </View>
);
