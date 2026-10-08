import type { ReactNativeOptions } from "@sentry/react-native";
import { dev } from "@/lib/constants";
import { isKlipyRequest } from "@/lib/gifs/klipy";

export const sentryOptions: ReactNativeOptions = {
  dsn: process.env.EXPO_PUBLIC_SENTRY_DSN,
  sendDefaultPii: true,
  environment: dev ? "development" : "production",
  beforeBreadcrumb: (breadcrumb) => (isKlipyRequest(breadcrumb.data?.url) ? null : breadcrumb),
};
