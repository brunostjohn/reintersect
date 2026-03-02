import type { Auth } from "@reintersect/backend/auth";
import type { QueryClient } from "@tanstack/svelte-query";
import { passkeyClient } from "@better-auth/passkey/client";
import { ssoClient } from "@better-auth/sso/client";
import { stripeClient } from "@better-auth/stripe/client";
import { ac } from "@reintersect/backend/acl";
import { waitlistClient } from "@reintersect/backend/auth/clientPlugins";
import { electronProxyClient } from "@reintersect/better-auth-electron/proxy";
import { dropAllDatabases } from "@reintersect/database/zero";
import { captureException, withScope } from "@sentry/sveltekit";
import {
  adminClient,
  apiKeyClient,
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
import { PUBLIC_GOOGLE_ONETAP_CLIENT_ID } from "$env/static/public";
import { API_URL } from "./constants";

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
      ac,
    }),
    adminClient(),
    magicLinkClient(),
    twoFactorClient(),
    apiKeyClient(),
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

export const handleSignOut = async (qc: QueryClient) => {
  const { error } = await auth.signOut({
    fetchOptions: {
      onError: () => void toast.error("Failed to sign out"),

      onSuccess: () => void toast.success("Signed out!"),
    },
  });
  if (error) {
    toast.error("Failed to sign out");
  }

  await qc.invalidateQueries({ queryKey: ["authContext"] });
  await qc.refetchQueries({ queryKey: ["authContext"] });

  const { errors } = await dropAllDatabases();
  if (errors.length > 0) {
    toast.error("Failed to sign out");
  }
  await goto(resolve("/auth"));
};
