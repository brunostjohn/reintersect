import { dropAllDatabases } from "@reintersect/database/zero";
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
      await zero?.close().catch(captureException);

      const { errors } = await dropAllDatabases().catch((databaseError) => {
        captureException(databaseError);
        return { errors: [] };
      });
      for (const error of errors) captureException(error);

      const { error: signOutError } = await auth.signOut().catch((cause) => ({ error: cause }));

      // clear() drops the cache without refetching active observers, which
      // strands still-mounted screens (e.g. accept-invite) on the stale
      // signed-in state; resetQueries() wipes and refetches them.
      await queryClient.resetQueries().catch(captureException);

      // A failed sign-out means the session survived; fail the mutation
      // instead of claiming success (the reset above already refetched the
      // still-signed-in state, so the UI stays truthful).
      if (signOutError) {
        captureException(signOutError);
        throw signOutError instanceof Error
          ? signOutError
          : new Error("Sign out failed", { cause: signOutError });
      }

      await clearBadge();
      if (isDesktop.current) void app.setBadgeCount(0).catch(captureException);

      posthog.reset();

      const target = typeof redirectTo === "function" ? redirectTo() : redirectTo;
      if (target) await goto(target).catch(captureException);
    },
    onSuccess: () => void toast.success("Signed out!"),
    onError: () => void toast.error("Sign out failed. Please try again."),
  }));
};
