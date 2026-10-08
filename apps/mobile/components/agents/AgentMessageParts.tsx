import { ActivityIndicator, View } from "react-native";
import { useIconColor } from "@/components/native/Icon";

const SPINNER_STYLE = { transform: [{ scale: 0.7 }] };

export const AgentSpinner = () => {
  const color = useIconColor("secondary");

  return (
    <View className="size-4 items-center justify-center">
      <ActivityIndicator size="small" color={color} style={SPINNER_STYLE} />
    </View>
  );
};
