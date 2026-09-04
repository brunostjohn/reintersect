import type { BetterAuthClientOptions } from "better-auth/client";
import { captureException, withScope } from "@sentry/react-native";

export const AUTH_FETCH_OPTIONS = {
  headers: { "x-reintersect-product": "mobile" },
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
} satisfies NonNullable<BetterAuthClientOptions["fetchOptions"]>;
