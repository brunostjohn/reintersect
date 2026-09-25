import { m } from "@reintersect/copy/messages";
import { useZero, ZERO_CONTEXT_KEY } from "@reintersect/zero-svelte";
import { captureException } from "@sentry/sveltekit";
import { createMutation, useQueryClient } from "@tanstack/svelte-query";
import { app } from "@todesktop/client-core";
import { hasContext } from "svelte";
import { toast } from "svelte-sonner";
import { goto } from "$app/navigation";
import { resolve } from "$app/paths";
import { auth } from "$lib/authClient";
import { useIsDesktop } from "$lib/hooks";
import { posthog } from "$lib/posthog";
import { unregisterCurrentPushSubscription } from "$lib/push";
import { clearBadge } from "$lib/pwa/badge";

interface CreateLogoutMutationOptions {
  redirectTo?: string | false | (() => string | false);
  unregisterCurrentDevice?: () => Promise<void>;
}

interface LogoutZeroClient {
  delete: () => Promise<{ errors: unknown[] }>;
}

interface CompleteLocalLogoutCleanupOptions {
  closeZero: (() => Promise<void>) | undefined;
  isDesktop: boolean;
  zeroClient: LogoutZeroClient | undefined;
}

const SERVER_MUTATION_DRAIN_TIMEOUT_MS = 1500;

const completeLocalLogoutCleanup = async ({
  closeZero,
  isDesktop,
  zeroClient,
}: CompleteLocalLogoutCleanupOptions) => {
  await closeZero?.().catch(captureException);

  const { errors } = (await zeroClient?.delete().catch((databaseError) => {
    captureException(databaseError);
    return { errors: [] };
  })) ?? { errors: [] };
  for (const error of errors) captureException(error);

  await clearBadge().catch(captureException);
  if (isDesktop) await app.setBadgeCount(0).catch(captureException);
};

export const createLogoutMutation = ({
  redirectTo = resolve("/auth"),
  unregisterCurrentDevice = unregisterCurrentPushSubscription,
}: CreateLogoutMutationOptions = {}) => {
  const queryClient = useQueryClient();
  const isDesktop = useIsDesktop();
  const zero = hasContext(ZERO_CONTEXT_KEY) ? useZero() : undefined;

  return createMutation(() => ({
    mutationKey: ["logout"],
    mutationFn: async () => {
      await unregisterCurrentDevice().catch(captureException);
      await zero
        ?.waitForServerMutations({ timeoutMs: SERVER_MUTATION_DRAIN_TIMEOUT_MS })
        .catch(() => undefined);
      const { error: signOutError } = await auth.signOut().catch((cause) => ({ error: cause }));

      if (signOutError) {
        await queryClient
          .resetQueries({ exact: true, queryKey: ["authContext"] })
          .catch(captureException);
        captureException(signOutError);
        throw signOutError instanceof Error
          ? signOutError
          : new Error("Sign out failed", { cause: signOutError });
      }

      queryClient.removeQueries({
        predicate: ({ queryKey }) => queryKey[0] !== "authContext",
      });
      await queryClient
        .resetQueries({ exact: true, queryKey: ["authContext"] })
        .catch(captureException);
      const zeroClient = zero?.current ?? undefined;
      const closeZero = zero?.close.bind(zero);
      posthog.reset();

      const target = typeof redirectTo === "function" ? redirectTo() : redirectTo;
      if (target) await goto(target).catch(captureException);

      void completeLocalLogoutCleanup({ closeZero, isDesktop: isDesktop.current, zeroClient });
    },
    onSuccess: () => void toast.success(m.sidebar_chrome_signed_out()),
    onError: () => void toast.error(m.sidebar_chrome_sign_out_failed()),
  }));
};
