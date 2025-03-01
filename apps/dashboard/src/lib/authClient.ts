import { createAuthClient } from "better-auth/svelte";
import {
  emailOTPClient,
  organizationClient,
  adminClient,
  magicLinkClient,
  twoFactorClient,
  oneTapClient,
  inferAdditionalFields,
  passkeyClient,
  ssoClient,
} from "better-auth/client/plugins";
import { captureException } from "@sentry/sveltekit";
import type { auth as authEx } from "@/auth/better-auth";
import { API_URL } from "./constants";
import { PUBLIC_GOOGLE_ONETAP_CLIENT_ID } from "$env/static/public";

export const auth = createAuthClient({
  baseURL: `${API_URL}/auth`,
  plugins: [
    emailOTPClient(),
    organizationClient(),
    adminClient(),
    magicLinkClient(),
    twoFactorClient(),
    oneTapClient({
      clientId: PUBLIC_GOOGLE_ONETAP_CLIENT_ID,
    }),
    passkeyClient(),
    ssoClient(),
    inferAdditionalFields<typeof authEx>(),
  ],
  fetchOptions: {
    onError: (error) => {
      captureException(error);
    },
  },
});
