import "@reintersect/ui-react-native/globals.css";
import "react-native-reanimated";
import { init, wrap } from "@sentry/react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import * as SplashScreen from "expo-splash-screen";
import { verifyInstallation } from "nativewind";
import { useState } from "react";
import { RootNavigator } from "@/components/RootNavigator";
import { sentryOptions } from "@/lib/sentry";

init(sentryOptions);

SplashScreen.preventAutoHideAsync();

const RootLayout = () => {
  verifyInstallation();

  const [queryClient] = useState(() => new QueryClient());

  return (
    <QueryClientProvider client={queryClient}>
      <RootNavigator />
    </QueryClientProvider>
  );
};

export default wrap(RootLayout);
