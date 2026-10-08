import { PostHog } from "posthog-react-native";
import { API_URL, dev } from "@/lib/constants";

const apiKey =
  process.env.EXPO_PUBLIC_APP_STAGE === "production"
    ? process.env.EXPO_PUBLIC_POSTHOG_KEY
    : process.env.EXPO_PUBLIC_POSTHOG_DEV_KEY;
export const posthogConfigured = !dev && !!apiKey;

export const posthog = new PostHog(apiKey ?? "disabled", {
  disabled: !posthogConfigured,
  host: `${API_URL}/events`,
});

const identifiedUser: { id: string | null } = { id: null };

const stringField = (value: unknown) => (typeof value === "string" ? value : null);

interface IdentifiableUser {
  readonly id: string;
  readonly email: string;
  readonly name: string;
  readonly firstName?: unknown;
  readonly lastName?: unknown;
}

export const identifyUser = (user: IdentifiableUser) => {
  if (identifiedUser.id === user.id) return;
  identifiedUser.id = user.id;
  posthog.identify(user.id, {
    email: user.email,
    firstName: stringField(user.firstName),
    lastName: stringField(user.lastName),
    name: user.name,
  });
};

export const resetAnalytics = () => {
  identifiedUser.id = null;
  posthog.reset();
};
