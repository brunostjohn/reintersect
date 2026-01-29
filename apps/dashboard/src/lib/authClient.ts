import { stripeClient } from "@better-auth/stripe/client";
import { captureException, withScope } from "@sentry/sveltekit";
import {
  adminClient,
  emailOTPClient,
  inferAdditionalFields,
  magicLinkClient,
  oneTapClient,
  organizationClient,
  twoFactorClient,
  apiKeyClient,
  customSessionClient,
} from "better-auth/client/plugins";
import { passkeyClient } from "@better-auth/passkey/client";
import { ssoClient } from "@better-auth/sso/client";
import { createAuthClient } from "better-auth/svelte";
import { ac } from "@reintersect/backend/acl";
import type { auth as authEx } from "@/auth/better-auth";
import { PUBLIC_GOOGLE_ONETAP_CLIENT_ID } from "$env/static/public";
import { API_URL } from "./constants";
import { waitlistClient } from "./authClient/waitlist";

export const auth = createAuthClient({
  baseURL: `${API_URL}/auth`,
  plugins: [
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
    inferAdditionalFields<typeof authEx>(),
    customSessionClient<typeof authEx>(),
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
