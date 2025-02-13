import { createAuthClient } from "better-auth/svelte";
import type { Auth } from "@reintersect/backend";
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
import { API_URL } from "./constants";

export const auth = createAuthClient({
  baseURL: API_URL,
  plugins: [
    emailOTPClient(),
    organizationClient(),
    adminClient(),
    magicLinkClient(),
    twoFactorClient(),
    oneTapClient({
      // SORT THIS
      clientId: "abcd",
    }),
    passkeyClient(),
    ssoClient(),
    inferAdditionalFields<Auth>(),
  ],
  user: {
    additionalFields: {
      firstName: {
        type: "string",
        required: false,
      },
      lastName: {
        type: "string",
        required: false,
      },
    },
  },
});
