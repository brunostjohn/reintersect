import { NAV_THEME } from "@/lib/theme";
import "@reintersect/ui-react-native/globals.css";
import "react-native-reanimated";
import { RegistryProvider } from "@effect-atom/atom-react";
import { Inter_100Thin } from "@expo-google-fonts/inter/100Thin";
import { Inter_100Thin_Italic } from "@expo-google-fonts/inter/100Thin_Italic";
import { Inter_200ExtraLight } from "@expo-google-fonts/inter/200ExtraLight";
import { Inter_200ExtraLight_Italic } from "@expo-google-fonts/inter/200ExtraLight_Italic";
import { Inter_300Light } from "@expo-google-fonts/inter/300Light";
import { Inter_300Light_Italic } from "@expo-google-fonts/inter/300Light_Italic";
import { Inter_400Regular } from "@expo-google-fonts/inter/400Regular";
import { Inter_400Regular_Italic } from "@expo-google-fonts/inter/400Regular_Italic";
import { Inter_500Medium } from "@expo-google-fonts/inter/500Medium";
import { Inter_500Medium_Italic } from "@expo-google-fonts/inter/500Medium_Italic";
import { Inter_600SemiBold } from "@expo-google-fonts/inter/600SemiBold";
import { Inter_600SemiBold_Italic } from "@expo-google-fonts/inter/600SemiBold_Italic";
import { Inter_700Bold } from "@expo-google-fonts/inter/700Bold";
import { Inter_700Bold_Italic } from "@expo-google-fonts/inter/700Bold_Italic";
import { Inter_800ExtraBold } from "@expo-google-fonts/inter/800ExtraBold";
import { Inter_800ExtraBold_Italic } from "@expo-google-fonts/inter/800ExtraBold_Italic";
import { Inter_900Black } from "@expo-google-fonts/inter/900Black";
import { Inter_900Black_Italic } from "@expo-google-fonts/inter/900Black_Italic";
import { useFonts } from "@expo-google-fonts/inter/useFonts";
import { ThemeProvider } from "@react-navigation/native";
import { PortalHost } from "@rn-primitives/portal";
import { init, wrap } from "@sentry/react-native";
import { QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";
import { Stack } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { useColorScheme, verifyInstallation } from "nativewind";
import { useEffect } from "react";
import { auth } from "@/lib/auth";
import { sentryOptions } from "@/lib/sentry";

const queryClient = new QueryClient();

interface Subscription {
  status: string;
}

init(sentryOptions);

SplashScreen.preventAutoHideAsync();

function RootLayout() {
  verifyInstallation();

  const { colorScheme } = useColorScheme();

  const {
    data: session,
    isPending: isSessionPending,
    isRefetching: isSessionRefetching,
  } = auth.useSession();
  const {
    data: orgs,
    isPending: isOrgPending,
    isRefetching: isOrgRefetching,
  } = auth.useListOrganizations();

  const activeOrganizationId = session?.session?.activeOrganizationId;

  const isLoggedIn = !!session;
  const hasFinishedOnboardingYou =
    (!!session?.user.firstName && !!session?.user.lastName) || isSessionPending;
  const hasFinishedOnboardingWorkspace = orgs?.length !== 0 || isOrgPending;
  const hasPickedOrganization = activeOrganizationId !== null || isOrgPending;

  const subscriptionQuery = useQuery(
    {
      queryKey: ["subscription", activeOrganizationId],
      enabled: !!activeOrganizationId,
      queryFn: async () => {
        const subs = (await auth.subscription.list({
          query: {
            referenceId: activeOrganizationId ?? undefined,
            customerType: "organization",
          },

          fetchOptions: {
            throw: true,
          },
        })) as Subscription[];

        const activeSub = subs.find((subscription) => subscription.status === "active");
        const pastDueSub = subs.find((subscription) => subscription.status === "past_due");
        const sub = activeSub ?? pastDueSub;

        return sub;
      },
    },
    queryClient,
  );

  const hasActiveSubscription = subscriptionQuery.data?.status === "active";
  const hasPastDueSubscription = subscriptionQuery.data?.status === "past_due";
  const hasSubscription = hasActiveSubscription || hasPastDueSubscription;

  const [loaded, error] = useFonts({
    Inter_100Thin,
    Inter_200ExtraLight,
    Inter_300Light,
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
    Inter_800ExtraBold,
    Inter_900Black,
    Inter_100Thin_Italic,
    Inter_200ExtraLight_Italic,
    Inter_300Light_Italic,
    Inter_400Regular_Italic,
    Inter_500Medium_Italic,
    Inter_600SemiBold_Italic,
    Inter_700Bold_Italic,
    Inter_800ExtraBold_Italic,
    Inter_900Black_Italic,
  });

  useEffect(() => {
    if (loaded || error) {
      SplashScreen.hideAsync();
    }
  }, [loaded, error]);

  if (!(loaded || error)) {
    return null;
  }

  return (
    <RegistryProvider>
      <QueryClientProvider client={queryClient}>
        <ThemeProvider value={NAV_THEME[colorScheme ?? "dark"]}>
          <StatusBar style={colorScheme === "dark" ? "light" : "dark"} />
          <Stack>
            <Stack.Protected guard={!isLoggedIn}>
              <Stack.Screen name="login" options={{ headerShown: false }} />
              <Stack.Screen name="waitlist" options={{ headerShown: false }} />
              <Stack.Screen name="otp" options={{ headerShown: false }} />
            </Stack.Protected>

            <Stack.Protected
              guard={
                isLoggedIn &&
                !hasFinishedOnboardingYou &&
                !isSessionPending &&
                !isOrgPending &&
                !isSessionRefetching &&
                !isOrgRefetching &&
                !hasFinishedOnboardingWorkspace &&
                !hasPickedOrganization
              }
            >
              <Stack.Screen name="onboarding" options={{ headerShown: false }} />
            </Stack.Protected>

            <Stack.Protected
              guard={
                isLoggedIn &&
                hasFinishedOnboardingYou &&
                !isSessionPending &&
                !isOrgPending &&
                !isSessionRefetching &&
                !isOrgRefetching &&
                hasFinishedOnboardingWorkspace &&
                !hasPickedOrganization
              }
            >
              <Stack.Screen name="pick-org" options={{ headerShown: false }} />
            </Stack.Protected>

            <Stack.Protected
              guard={
                isLoggedIn &&
                hasFinishedOnboardingYou &&
                !isSessionPending &&
                !isOrgPending &&
                !isSessionRefetching &&
                !isOrgRefetching &&
                hasFinishedOnboardingWorkspace &&
                hasPickedOrganization &&
                !subscriptionQuery.isLoading &&
                !hasSubscription
              }
            >
              <Stack.Screen name="subscription" options={{ headerShown: false }} />
            </Stack.Protected>

            <Stack.Protected
              guard={
                isLoggedIn &&
                hasFinishedOnboardingYou &&
                hasFinishedOnboardingWorkspace &&
                hasPickedOrganization &&
                hasSubscription
              }
            >
              <Stack.Screen name="(app)" options={{ headerShown: false }} />
            </Stack.Protected>
          </Stack>
          <PortalHost />
        </ThemeProvider>
      </QueryClientProvider>
    </RegistryProvider>
  );
}

export default wrap(RootLayout);
