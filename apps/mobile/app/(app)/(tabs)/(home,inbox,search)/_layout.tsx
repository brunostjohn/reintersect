import { m } from "@reintersect/copy/messages";
import { Stack } from "expo-router";
import { useStackBarListeners } from "@/components/tabBar/TabBarProvider";
import { useNativeHeaderOptions } from "@/hooks/useNativeHeaderOptions";
import { useTheme } from "@/hooks/useTheme";

export const unstable_settings = {
  anchor: "index",
  inbox: { anchor: "index" },
  search: { anchor: "index" },
};

interface StackRootNavigation {
  canGoBack: () => boolean;
  goBack: () => void;
  getState: () => { index: number };
}

export default function SharedStackLayout() {
  const headerOptions = useNativeHeaderOptions();
  const screenListeners = useStackBarListeners("tabs");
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
    <Stack screenOptions={headerOptions} screenListeners={screenListeners}>
      <Stack.Screen name="index" />
      <Stack.Screen name="circle/[slug]/index" dangerouslySingular options={backToParent} />
      <Stack.Screen name="circle/[slug]/app-streams" dangerouslySingular options={backToParent} />
      <Stack.Screen name="circle/[slug]/conversations" dangerouslySingular options={backToParent} />
      <Stack.Screen name="circle/[slug]/board" dangerouslySingular options={backToParent} />
      <Stack.Screen name="circle/[slug]/table" dangerouslySingular options={backToParent} />
      <Stack.Screen name="circle/[slug]/slack" dangerouslySingular options={backToParent} />
      <Stack.Screen name="circle/[slug]/discord" dangerouslySingular options={backToParent} />
      <Stack.Screen name="circle/[slug]/settings/index" options={backToParent} />
      <Stack.Screen name="circle/[slug]/settings/general" options={backToParent} />
      <Stack.Screen name="circle/[slug]/settings/access" options={backToParent} />
      <Stack.Screen name="circle/[slug]/settings/members" options={backToParent} />
      <Stack.Screen name="circle/[slug]/settings/emoji" options={backToParent} />
      <Stack.Screen name="circle/[slug]/settings/notifications" options={backToParent} />
      <Stack.Screen name="circle/[slug]/settings/statuses" options={backToParent} />
      <Stack.Screen name="circle/[slug]/settings/apps/index" options={backToParent} />
      <Stack.Screen name="circle/[slug]/settings/memory" options={backToParent} />
      <Stack.Screen name="circle/[slug]/settings/integrations/index" options={backToParent} />
      <Stack.Screen name="circle/[slug]/settings/integrations/[provider]" options={backToParent} />
    </Stack>
  );
}
