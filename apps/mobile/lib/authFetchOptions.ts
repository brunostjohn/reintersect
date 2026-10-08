import type { BetterAuthClientOptions } from "better-auth/client";
import { captureException, withScope } from "@sentry/react-native";

export const AUTH_FETCH_OPTIONS = {
  headers: { "x-reintersect-product": "mobile" },
  onError: ({ error, request }) => {
    if (error.status === 0) return;

    const path = new URL(request.url).pathname;

    withScope((scope) => {
      scope.setContext("authRequest", {
        method: request.method,
        path,
        status: error.status,
      });

      scope.setFingerprint([path, request.method, error.status.toString()]);
      captureException(new Error("Auth request failed"));
    });
  },
} satisfies NonNullable<BetterAuthClientOptions["fetchOptions"]>;
