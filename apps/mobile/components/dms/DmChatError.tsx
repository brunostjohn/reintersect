import { m } from "@reintersect/copy/messages";
import { View } from "react-native";
import { ListError } from "@/components/ListError";
import { OfflineState } from "@/components/OfflineState";
import { useZeroConnection } from "@/hooks/useZeroConnection";

export interface DmChatErrorProps {
  readonly onRetry: () => void;
}

export const DmChatError = ({ onRetry }: DmChatErrorProps) => {
  const { offline } = useZeroConnection();

  return (
    <View className="flex-1 justify-center">
      {offline ? (
        <OfflineState />
      ) : (
        <ListError
          message={m.dms_load_failed()}
          action={{ label: m.common_actions_try_again(), onPress: onRetry }}
        />
      )}
    </View>
  );
};
