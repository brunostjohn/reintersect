import { m } from "@reintersect/copy/messages";
import { Stack, useRouter } from "expo-router";
import { PostHogProvider } from "posthog-react-native";
import { AppProviders } from "@/components/AppProviders";
import { ToolkitLogoProfiler } from "@/components/brand/ToolkitLogoProfiler";
import { useOnboardingSetupLaunch } from "@/components/onboarding/setupLaunch";
import { PosthogTracker } from "@/components/PosthogTracker";
import { useNativeHeaderOptions } from "@/hooks/useNativeHeaderOptions";
import { posthog } from "@/lib/posthog";
import { ZeroProvider } from "@/lib/zero";

export const unstable_settings = { anchor: "(tabs)" };

const AppStack = () => {
  const router = useRouter();
  const headerOptions = useNativeHeaderOptions();
  useOnboardingSetupLaunch(() => router.push("/setup"));

  return (
    <Stack screenOptions={headerOptions}>
      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      <Stack.Screen name="conversation/[id]" dangerouslySingular />
      <Stack.Screen name="person/[id]" dangerouslySingular />
      <Stack.Screen name="agent/[id]" dangerouslySingular />
      <Stack.Screen name="file/[id]" dangerouslySingular />
      <Stack.Screen name="video/[id]" dangerouslySingular />
      <Stack.Screen name="call/[callId]/summary" dangerouslySingular />
      <Stack.Screen name="composer" options={{ headerTransparent: false, presentation: "modal" }} />
      <Stack.Screen name="web" options={{ animation: "none", headerShown: false }} />
      <Stack.Screen
        name="call/schedule"
        options={({ route }) => ({
          headerShown: true,
          presentation: "modal",
          title: "callId" in (route.params ?? {}) ? m.calls_move_title() : m.calls_schedule_title(),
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
    </Stack>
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
