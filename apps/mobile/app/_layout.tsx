import { NAV_THEME } from "@/lib/theme";
import "./globals.css";

import { RegistryProvider } from "@effect-atom/atom-react";
import { ThemeProvider } from "@react-navigation/native";
import { PortalHost } from "@rn-primitives/portal";
import { init, wrap } from "@sentry/react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useColorScheme } from "react-native";
import { dev } from "@/lib";

const queryClient = new QueryClient();

init({
  dsn: process.env.EXPO_SENTRY_DSN,
  sendDefaultPii: true,
  environment: dev ? "development" : "production",
});

function RootLayout() {
  const colorScheme = useColorScheme();

  return (
    <RegistryProvider>
      <QueryClientProvider client={queryClient}>
        <ThemeProvider value={NAV_THEME[colorScheme ?? "dark"]}>
          <StatusBar style={colorScheme === "dark" ? "light" : "dark"} />
          <Stack />
          <PortalHost />
        </ThemeProvider>
      </QueryClientProvider>
    </RegistryProvider>
  );
}

export default wrap(RootLayout);
