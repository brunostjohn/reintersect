import type { ChatArchiveProvider } from "@/components/chatArchive/types";
import type { OnboardingFlow } from "@/components/onboarding/steps";
import { useQuery } from "@tanstack/react-query";
import { Array, Duration, Effect } from "effect";
import { CHAT_ARCHIVE_PROVIDERS } from "@/components/chatArchive/archiveProvider";
import { onboardingSteps } from "@/components/onboarding/steps";
import { auth } from "@/lib/auth";
import { dev } from "@/lib/constants";
import { APIClient } from "@/lib/effect/api";
import { eq } from "@/lib/effect/client";
import { posthog } from "@/lib/posthog";

const IMPORT_FLAGS: Record<ChatArchiveProvider, string> = {
  discord: "discord-import",
  slack: "slack-import",
};

const AUTH_DATA_STALE = Duration.minutes(5);

export const importProviders = () =>
  Array.filter(
    CHAT_ARCHIVE_PROVIDERS,
    (provider) => dev || posthog.isFeatureEnabled(IMPORT_FLAGS[provider]) === true,
  );

export const useOnboardingSteps = (flow: OnboardingFlow) => {
  const userId = auth.useSession().data?.user.id ?? "";

  const authData = useQuery(
    eq.queryOptions({
      queryKey: ["onboardingAuthData", userId],
      enabled: userId.length > 0 && flow === "owner",
      staleTime: Duration.toMillis(AUTH_DATA_STALE),
      retry: false,
      queryFn: Effect.fnUntraced(function* () {
        const client = yield* APIClient;
        return yield* client.User.getAuthData();
      }),
    }),
  );

  return onboardingSteps({
    flow,
    includeDomain: authData.data?.usesPublicEmailDomain !== true,
    importProviders: importProviders(),
  });
};
