import type { ReactNativeOptions } from "@sentry/react-native";
import { dev } from "@/lib/constants";

export const sentryOptions: ReactNativeOptions = {
  dsn: process.env.EXPO_SENTRY_DSN,
  sendDefaultPii: true,
  environment: dev ? "development" : "production",
};
