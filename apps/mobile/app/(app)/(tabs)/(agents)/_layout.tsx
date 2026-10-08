import { Stack } from "expo-router";
import { useNativeHeaderOptions } from "@/hooks/useNativeHeaderOptions";

export default function AgentsStackLayout() {
  const headerOptions = useNativeHeaderOptions();

  return <Stack screenOptions={headerOptions} />;
}
