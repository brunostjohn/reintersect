/// <reference types="better-auth/client" />
/// <reference types="zod/v4" />
/// <reference types="better-call" />
/// <reference types="@better-auth/sso" />
/// <reference types="@better-auth/stripe" />

import type { Auth } from "@reintersect/backend/auth";
import { expoClient } from "@better-auth/expo/client";
import { stripeClient } from "@better-auth/stripe/client";
import { API_URL } from "@lib/constants";
import { ac, adminRole, memberRole, ownerRole } from "@reintersect/backend/acl";
import { waitlistClient } from "@reintersect/backend/auth/clientPlugins";
import {
  customSessionClient,
  emailOTPClient,
  inferAdditionalFields,
  organizationClient,
} from "better-auth/client/plugins";
import { createAuthClient } from "better-auth/react";
import * as SecureStore from "expo-secure-store";
import { AUTH_FETCH_OPTIONS } from "./authFetchOptions";

export const auth = createAuthClient({
  baseURL: `${API_URL}/auth`,
  plugins: [
    expoClient({
      scheme: "com.reintersect.mobile",
      storagePrefix: "reintersect",
      storage: SecureStore,
    }),
    emailOTPClient(),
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
    customSessionClient<Auth>(),
  ],
  fetchOptions: AUTH_FETCH_OPTIONS,
});
