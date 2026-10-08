import { Stack } from "expo-router";
import { useNativeHeaderOptions } from "@/hooks/useNativeHeaderOptions";

export default function InboxStackLayout() {
  const headerOptions = useNativeHeaderOptions();

  return <Stack screenOptions={headerOptions} />;
}
