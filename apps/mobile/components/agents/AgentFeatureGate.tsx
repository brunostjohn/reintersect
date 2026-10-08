import type { ReactNode } from "react";
import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { useRouter } from "expo-router";
import { useEffect } from "react";
import { ActivityIndicator, View } from "react-native";
import { useAgentsEnabled } from "@/components/PosthogTracker";

export const AgentFeatureGate = ({
  children,
  returnTo,
}: {
  children: ReactNode;
  returnTo?: "/(app)/(tabs)/(home)" | "/settings";
}) => {
  const router = useRouter();
  const enabled = useAgentsEnabled();

  useEffect(() => {
    if (enabled === false && returnTo) router.replace(returnTo);
  }, [enabled, router, returnTo]);

  if (enabled === null)
    return (
      <View className="flex-1 items-center justify-center bg-background">
        <ActivityIndicator />
      </View>
    );
  if (!enabled)
    return (
      <View className="flex-1 items-center justify-center bg-background px-6">
        <Text className="text-center text-muted-foreground">{m.mobile_agents_unavailable()}</Text>
      </View>
    );
  return children;
};
