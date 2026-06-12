/// <reference types="better-call" />
/// <reference types="@better-auth/sso" />
/// <reference types="@better-auth/stripe" />

import type { Auth } from "@reintersect/backend/auth";
import type { BetterAuthClientPlugin } from "better-auth/client";
import type { AccessControl } from "better-auth/plugins/access";
import { apiKeyClient } from "@better-auth/api-key/client";
import { electronClient } from "@better-auth/electron/client";
import { storage } from "@better-auth/electron/storage";
import { passkeyClient } from "@better-auth/passkey/client";
import { ssoClient } from "@better-auth/sso/client";
import { stripeClient } from "@better-auth/stripe/client";
import { ac, adminRole, memberRole, ownerRole } from "@reintersect/backend/acl";
import { waitlistClient } from "@reintersect/backend/auth/clientPlugins";
import { captureException, withScope } from "@sentry/electron";
import { createAuthClient } from "better-auth/client";
import {
  adminClient,
  customSessionClient,
  emailOTPClient,
  inferAdditionalFields,
  magicLinkClient,
  organizationClient,
  twoFactorClient,
} from "better-auth/client/plugins";
import { API_URL, APP_URL } from "@/constants";

export const auth = createAuthClient({
  baseURL: `${API_URL}/auth`,
  plugins: [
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
    passkeyClient(),
    ssoClient(),
    stripeClient({
      subscription: true,
    }),
    waitlistClient(),
    inferAdditionalFields<Auth>(),
    customSessionClient<Auth>(),
    electronClient({
      signInURL: `${APP_URL}/auth/desktop`,
      protocol: {
        scheme: "com.reintersect.desktop",
      },
      storage: storage(),
    }),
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
