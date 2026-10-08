import { m } from "@reintersect/copy/messages";
import { Stack } from "expo-router";
import { useNativeHeaderOptions } from "@/hooks/useNativeHeaderOptions";
import { useTheme } from "@/hooks/useTheme";

export const unstable_settings = {
  anchor: "index",
  search: { anchor: "index" },
};

interface StackRootNavigation {
  canGoBack: () => boolean;
  goBack: () => void;
  getState: () => { index: number };
}

export default function SharedStackLayout() {
  const headerOptions = useNativeHeaderOptions();
  const theme = useTheme();

  const backToParent = ({ navigation }: { navigation: StackRootNavigation }) =>
    navigation.getState().index === 0 && navigation.canGoBack()
      ? {
          unstable_headerLeftItems: () => [
            {
              type: "button" as const,
              label: m.common_actions_back(),
              icon: { type: "sfSymbol" as const, name: "chevron.backward" as const },
              tintColor: theme.foreground,
              onPress: () => navigation.goBack(),
            },
          ],
        }
      : {};

  return (
    <Stack screenOptions={headerOptions}>
      <Stack.Screen name="index" />
      <Stack.Screen name="circle/[slug]/index" dangerouslySingular options={backToParent} />
      <Stack.Screen name="circle/[slug]/app-streams" dangerouslySingular options={backToParent} />
      <Stack.Screen name="circle/[slug]/slack" dangerouslySingular options={backToParent} />
      <Stack.Screen name="circle/[slug]/discord" dangerouslySingular options={backToParent} />
    </Stack>
  );
}
