import { m } from "@reintersect/copy/messages";
import { useRouter } from "expo-router";
import { SearchX } from "lucide-react-native";
import { View } from "react-native";
import { EmptyState } from "@/components/EmptyState";

export const NotFoundState = ({ message }: { message: string }) => {
  const router = useRouter();

  return (
    <View className="flex-1 items-center justify-center">
      <EmptyState
        icon={SearchX}
        message={message}
        action={{ label: m.common_actions_go_back(), onPress: () => router.back() }}
      />
    </View>
  );
};
