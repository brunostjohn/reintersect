import { Stack } from "expo-router";
import { useStackBarListeners } from "@/components/tabBar/TabBarProvider";
import { useNativeHeaderOptions } from "@/hooks/useNativeHeaderOptions";

export default function AgentsStackLayout() {
  const headerOptions = useNativeHeaderOptions();
  const screenListeners = useStackBarListeners("tabs");

  return <Stack screenOptions={headerOptions} screenListeners={screenListeners} />;
}
