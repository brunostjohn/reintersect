/// <reference types="better-auth/client" />
/// <reference types="zod/v4" />
/// <reference types="better-call" />
/// <reference types="@better-auth/sso" />
/// <reference types="@better-auth/stripe" />

import type { Auth } from "@reintersect/backend/auth";
import { apiKeyClient } from "@better-auth/api-key/client";
import { expoClient } from "@better-auth/expo/client";
import { stripeClient } from "@better-auth/stripe/client";
import { ac, adminRole, memberRole, ownerRole } from "@reintersect/backend/acl";
import { waitlistClient } from "@reintersect/backend/auth/clientPlugins";
import {
  customSessionClient,
  emailOTPClient,
  inferAdditionalFields,
  inferOrgAdditionalFields,
  organizationClient,
} from "better-auth/client/plugins";
import { createAuthClient } from "better-auth/react";
import * as SecureStore from "expo-secure-store";
import { API_URL, AUTH_COOKIE_PREFIX } from "@/lib/constants";
import { AUTH_FETCH_OPTIONS } from "./authFetchOptions";

export const auth = createAuthClient({
  baseURL: `${API_URL}/auth`,
  plugins: [
    expoClient({
      scheme: "com.reintersect.mobile",
      cookiePrefix: AUTH_COOKIE_PREFIX,
      storagePrefix: "reintersect",
      storage: SecureStore,
    }),
    emailOTPClient(),
    organizationClient({
      ac,
      schema: inferOrgAdditionalFields({
        organization: {
          additionalFields: {
            imageTransformedAt: { type: "date", required: false, input: false },
          },
        },
      }),
      roles: {
        admin: adminRole,
        member: memberRole,
        owner: ownerRole,
      },
    }),
    stripeClient({
      subscription: true,
    }),
    apiKeyClient(),
    waitlistClient(),
    inferAdditionalFields<Auth>(),
    customSessionClient<Auth>(),
  ],
  fetchOptions: AUTH_FETCH_OPTIONS,
});
