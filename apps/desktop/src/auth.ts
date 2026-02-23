import type { Auth } from "@reintersect/backend/auth";
import { passkeyClient } from "@better-auth/passkey/client";
import { ssoClient } from "@better-auth/sso/client";
import { stripeClient } from "@better-auth/stripe/client";
import { ac } from "@reintersect/backend/acl";
import { waitlistClient } from "@reintersect/backend/auth/clientPlugins";
import { electronClient } from "@reintersect/better-auth-electron/client";
import { captureException, withScope } from "@sentry/electron";
import { createAuthClient } from "better-auth/client";
import {
  adminClient,
  apiKeyClient,
  customSessionClient,
  emailOTPClient,
  inferAdditionalFields,
  magicLinkClient,
  organizationClient,
  twoFactorClient,
} from "better-auth/client/plugins";
import Store from "electron-store";
import { API_URL, APP_URL } from "@/constants";

export const auth = createAuthClient({
  baseURL: `${API_URL}/auth`,
  plugins: [
    electronClient({
      redirectURL: `${APP_URL}/auth`,
      protocol: {
        scheme: "com.reintersect.desktop",
      },
      storage: new Store(),
    }),
    emailOTPClient(),
    organizationClient({
      ac,
    }),
    adminClient(),
    magicLinkClient(),
    twoFactorClient(),
    apiKeyClient(),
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
