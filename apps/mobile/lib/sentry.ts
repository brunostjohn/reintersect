import type { ReactNativeOptions } from "@sentry/react-native";
import { dev } from "@/lib/constants";
import { isKlipyRequest } from "@/lib/gifs/klipy";

const sentryEnvironment = () => {
  if (dev) return "development";
  return process.env.EXPO_PUBLIC_APP_STAGE === "production" ? "production" : "staging";
};

export const sentryOptions: ReactNativeOptions = {
  dsn: process.env.EXPO_PUBLIC_SENTRY_DSN,
  sendDefaultPii: true,
  environment: sentryEnvironment(),
  beforeBreadcrumb: (breadcrumb) => (isKlipyRequest(breadcrumb.data?.url) ? null : breadcrumb),
};
