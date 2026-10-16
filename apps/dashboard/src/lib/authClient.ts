import { currentOnboardingFlowId } from "$lib/analytics/onboardingFlow";
import { productHeaders } from "$lib/product";
/// <reference types="@better-auth/core" />
/// <reference types="@better-fetch/fetch" />
/// <reference types="better-call" />
/// <reference types="@better-auth/sso" />
/// <reference types="@better-auth/stripe" />
/// <reference types="better-auth/client" />
/// <reference types="zod/v4" />

import type { Auth } from "@reintersect/backend/auth";
import { apiKeyClient } from "@better-auth/api-key/client";
import { stripeClient } from "@better-auth/stripe/client";
import { ac, adminRole, memberRole, ownerRole } from "@reintersect/backend/acl";
import { waitlistClient } from "@reintersect/backend/auth/clientPlugins";
import { captureException, withScope } from "@sentry/sveltekit";
import {
  emailOTPClient,
  inferAdditionalFields,
  inferOrgAdditionalFields,
  jwtClient,
  oidcClient,
  organizationClient,
} from "better-auth/client/plugins";
import { createAuthClient } from "better-auth/svelte";
import { API_URL } from "$lib/constants";

export const auth = createAuthClient({
  baseURL: `${API_URL}/auth`,
  plugins: [
    emailOTPClient(),
    apiKeyClient(),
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
    oidcClient(),
    jwtClient(),
    waitlistClient(),
    inferAdditionalFields<Auth>(),
  ],
  fetchOptions: {
    headers: productHeaders(),
    onRequest: (request) => {
      const onboardingFlowId = currentOnboardingFlowId();
      if (onboardingFlowId)
        request.headers.set("x-reintersect-onboarding-flow-id", onboardingFlowId);
      return request;
    },
    onError: ({ error, request, response }) => {
      if (error.status === 0) return;

      withScope((scope) => {
        scope.setContext("authRequest", {
          requestUrl: request.url,
        });

        scope.setFingerprint([request.url.toString(), request.method, error.status.toString()]);

        // i18n-ignore: Sentry capture text, never rendered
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
