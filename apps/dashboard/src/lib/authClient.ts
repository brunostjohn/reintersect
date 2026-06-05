/// <reference types="@better-auth/core" />
/// <reference types="@better-fetch/fetch" />
/// <reference types="better-call" />
/// <reference types="@better-auth/sso" />

import type { Auth } from "@reintersect/backend/auth";
import type { QueryClient } from "@tanstack/svelte-query";
import type { BetterAuthClientPlugin } from "better-auth/client";
import type { AccessControl } from "better-auth/plugins/access";
import type { Z } from "./components/zero/Z.svelte";
import { apiKeyClient } from "@better-auth/api-key/client";
import { electronProxyClient } from "@better-auth/electron/proxy";
import { passkeyClient } from "@better-auth/passkey/client";
import { ssoClient } from "@better-auth/sso/client";
import { stripeClient } from "@better-auth/stripe/client";
import { ac, adminRole, memberRole, ownerRole } from "@reintersect/backend/acl";
import { waitlistClient } from "@reintersect/backend/auth/clientPlugins";
import { dropAllDatabases } from "@reintersect/database/zero";
import { captureException, withScope } from "@sentry/sveltekit";
import {
  adminClient,
  customSessionClient,
  emailOTPClient,
  inferAdditionalFields,
  magicLinkClient,
  oneTapClient,
  organizationClient,
  twoFactorClient,
} from "better-auth/client/plugins";
import { createAuthClient } from "better-auth/svelte";
import { toast } from "svelte-sonner";
import { goto } from "$app/navigation";
import { resolve } from "$app/paths";
import { API_URL } from "$lib/constants";
import { PUBLIC_GOOGLE_ONETAP_CLIENT_ID } from "$env/static/public";

export const auth = createAuthClient({
  baseURL: `${API_URL}/auth`,
  plugins: [
    electronProxyClient({
      protocol: {
        scheme: "com.reintersect.desktop",
      },
    }),
    emailOTPClient(),
    organizationClient({
      ac: ac as AccessControl,
      roles: {
        admin: adminRole,
        member: memberRole,
        owner: ownerRole,
      },
    }),
    adminClient(),
    magicLinkClient(),
    twoFactorClient(),
    apiKeyClient() as unknown as BetterAuthClientPlugin,
    oneTapClient({
      clientId: PUBLIC_GOOGLE_ONETAP_CLIENT_ID,
    }),
    passkeyClient(),
    ssoClient(),
    stripeClient({
      subscription: true,
    }),
    waitlistClient(),
    inferAdditionalFields<Auth>(),
    customSessionClient<Auth>(),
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

  await z?.close();

  const { errors } = await dropAllDatabases();
  if (errors.length > 0) {
    toast.error("Failed to sign out");
  }
  if (redirectTo) await goto(redirectTo);
};
