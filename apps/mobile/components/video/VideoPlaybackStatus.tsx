import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { TriangleAlert, VideoOff } from "lucide-react-native";
import { ActivityIndicator, View } from "react-native";
import { EmptyState } from "@/components/EmptyState";

export interface VideoPlaybackStatusProps {
  unavailable: boolean;
  isError: boolean;
  status: "Uploading" | "Preparing" | "Ready" | "Errored" | undefined;
  onRetry: () => void;
}

export const VideoPlaybackStatus = ({
  unavailable,
  isError,
  status,
  onRetry,
}: VideoPlaybackStatusProps) => {
  if (unavailable) {
    return (
      <View className="flex-1 justify-center">
        <EmptyState icon={VideoOff} size="compact" message={m.mobile_video_unavailable()} />
      </View>
    );
  }

  if (isError || status === "Errored" || status === "Ready") {
    return (
      <View className="flex-1 justify-center">
        <EmptyState
          icon={TriangleAlert}
          size="compact"
          message={
            !isError && status === "Errored"
              ? m.mobile_video_processing_failed()
              : m.mobile_video_load_failed()
          }
          action={{ label: m.common_actions_retry(), onPress: onRetry }}
        />
      </View>
    );
  }

  return (
    <View className="flex-1 items-center justify-center gap-3 px-10">
      <ActivityIndicator />
      {status === undefined ? null : (
        <Text className="text-center text-muted-foreground text-subhead">
          {m.mobile_video_preparing()}
        </Text>
      )}
    </View>
  );
};
