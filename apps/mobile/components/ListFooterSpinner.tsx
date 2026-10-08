import { ActivityIndicator, View } from "react-native";

export const ListFooterSpinner = () => (
  <View className="items-center py-4">
    <ActivityIndicator size="small" />
  </View>
);
