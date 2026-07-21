/// <reference types="@better-auth/core" />
/// <reference types="@better-fetch/fetch" />
/// <reference types="better-call" />
/// <reference types="@better-auth/sso" />
/// <reference types="@better-auth/stripe" />
/// <reference types="better-auth/client" />
/// <reference types="zod/v4" />

import type { Auth } from "@reintersect/backend/auth";
import type { Z } from "@reintersect/zero-svelte";
import type { QueryClient } from "@tanstack/svelte-query";
import { apiKeyClient } from "@better-auth/api-key/client";
import { stripeClient } from "@better-auth/stripe/client";
import { ac, adminRole, memberRole, ownerRole } from "@reintersect/backend/acl";
import { waitlistClient } from "@reintersect/backend/auth/clientPlugins";
import { dropAllDatabases } from "@reintersect/database/zero";
import { captureException, withScope } from "@sentry/sveltekit";
import { app } from "@todesktop/client-core";
import {
  emailOTPClient,
  inferAdditionalFields,
  organizationClient,
} from "better-auth/client/plugins";
import { createAuthClient } from "better-auth/svelte";
import { toast } from "svelte-sonner";
import { goto } from "$app/navigation";
import { resolve } from "$app/paths";
import { API_URL } from "$lib/constants";
import { useIsDesktop } from "$lib/hooks/useIsDesktop.svelte";

export const auth = createAuthClient({
  baseURL: `${API_URL}/auth`,
  plugins: [
    emailOTPClient(),
    apiKeyClient(),
    organizationClient({
      ac,
      roles: {
        admin: adminRole,
        member: memberRole,
        owner: ownerRole,
      },
    }),
    stripeClient({
      subscription: true,
    }),
    waitlistClient(),
    inferAdditionalFields<Auth>(),
  ],
  fetchOptions: {
    onError: ({ error, request, response }) => {
      if (error.status === 0) return;

      withScope((scope) => {
        scope.setContext("authRequest", {
          requestUrl: request.url,
        });

        scope.setFingerprint([request.url.toString(), request.method, error.status.toString()]);

        const msg = error.statusText ?? error.message ?? "Unknown error";

        if (!msg.includes("No error message"))
          captureException(new Error(msg, { cause: error }), {
            extra: {
              request,
              response,
            },
          });
      });
    },
  },
});

export const handleSignOut = async (
  qc: QueryClient,
  z?: Z,
  redirectTo: string | false = resolve("/auth"),
) => {
  await auth.signOut({
    fetchOptions: {
      onError: () => void toast.error("Failed to sign out"),

      onSuccess: () => void toast.success("Signed out!"),
    },
  });

  await qc.invalidateQueries({ queryKey: ["authContext"] });
  await qc.refetchQueries({ queryKey: ["authContext"] });

  if (useIsDesktop().current) void app.setBadgeCount(0);

  await z?.close();

  const { errors } = await dropAllDatabases();
  if (errors.length > 0) {
    toast.error("Failed to sign out");
  }
  if (redirectTo) await goto(redirectTo);
};
