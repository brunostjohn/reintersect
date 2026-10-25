import { m } from "@reintersect/copy/messages";
import { Stack, useRouter } from "expo-router";
import { PostHogProvider } from "posthog-react-native";
import { AppProviders } from "@/components/AppProviders";
import { ToolkitLogoProfiler } from "@/components/brand/ToolkitLogoProfiler";
import { useOnboardingSetupLaunch } from "@/components/onboarding/setupLaunch";
import { PosthogTracker } from "@/components/PosthogTracker";
import { FloatingTabBarHost } from "@/components/tabBar/FloatingTabBar";
import {
  TabBarProvider,
  useStackBarLayout,
  useStackBarListeners,
} from "@/components/tabBar/TabBarProvider";
import { useNativeHeaderOptions } from "@/hooks/useNativeHeaderOptions";
import { posthog } from "@/lib/posthog";
import { ZeroProvider } from "@/lib/zero";

export const unstable_settings = { anchor: "(tabs)" };

const MODAL_ROUTES: ReadonlySet<string> = new Set([
  "composer",
  "call/schedule",
  "call/[callId]/invite",
  "call/[callId]/live",
  "person/[id]/call/[callId]/index",
]);

const scheduleTitle = (params: object = {}) => {
  if (!("callId" in params)) return m.calls_schedule_title();

  return m.calls_move_title({ noun: "postId" in params ? "meeting" : "call" });
};

const AppNavigator = () => {
  const headerOptions = useNativeHeaderOptions();
  const screenListeners = useStackBarListeners("app", MODAL_ROUTES);
  const screenLayout = useStackBarLayout("app", MODAL_ROUTES);

  return (
    <>
      <Stack
        screenOptions={headerOptions}
        screenListeners={screenListeners}
        screenLayout={screenLayout}
      >
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="conversation/[id]" dangerouslySingular />
        <Stack.Screen name="person/[id]" dangerouslySingular />
        <Stack.Screen name="agent/[id]" dangerouslySingular />
        <Stack.Screen name="file/[id]" dangerouslySingular />
        <Stack.Screen name="video/[id]" dangerouslySingular />
        <Stack.Screen name="call/[callId]/summary" dangerouslySingular />
        <Stack.Screen name="person/[id]/call/[callId]/summary" dangerouslySingular />
        <Stack.Screen
          name="composer"
          options={{ headerTransparent: false, presentation: "modal" }}
        />
        <Stack.Screen name="web" options={{ animation: "none", headerShown: false }} />
        <Stack.Screen
          name="call/schedule"
          options={({ route }) => ({
            headerShown: true,
            presentation: "modal",
            title: scheduleTitle(route.params),
          })}
        />
        <Stack.Screen
          name="call/[callId]/invite"
          options={{ headerShown: false, presentation: "modal" }}
        />
        <Stack.Screen
          name="call/[callId]/live"
          options={{ gestureEnabled: false, headerShown: false, presentation: "fullScreenModal" }}
        />
        <Stack.Screen
          name="person/[id]/call/[callId]/index"
          options={{ gestureEnabled: false, headerShown: false, presentation: "fullScreenModal" }}
        />
      </Stack>
      <FloatingTabBarHost />
    </>
  );
};

const AppStack = () => {
  const router = useRouter();
  useOnboardingSetupLaunch(() => router.push("/setup"));

  return (
    <TabBarProvider>
      <AppNavigator />
    </TabBarProvider>
  );
};

export default function Layout() {
  return (
    <PostHogProvider client={posthog} autocapture={false}>
      <ZeroProvider>
        <PosthogTracker>
          <AppProviders>
            <AppStack />
            <ToolkitLogoProfiler />
          </AppProviders>
        </PosthogTracker>
      </ZeroProvider>
    </PostHogProvider>
  );
}
