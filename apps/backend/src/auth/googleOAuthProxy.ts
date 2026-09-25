import { oAuthProxy } from "better-auth/plugins";
import { Option } from "effect";

const GOOGLE_OAUTH_PROXY_PRODUCTION_URL = "https://dev.api-internal.corp.reintersect.com";

interface GoogleOAuthProxyOptions {
  readonly currentURL: string;
  readonly development: boolean;
  readonly secret: string | undefined;
  readonly stage: string;
}

export const usesGoogleOAuthProxy = (
  options: Pick<GoogleOAuthProxyOptions, "development" | "stage">,
) => options.development || options.stage === "dev";

export const resolveGoogleOAuthProxyPlugin = (options: GoogleOAuthProxyOptions) =>
  Option.liftPredicate(options, usesGoogleOAuthProxy).pipe(
    Option.map(({ currentURL, secret }) =>
      oAuthProxy({
        currentURL,
        productionURL: GOOGLE_OAUTH_PROXY_PRODUCTION_URL,
        secret: Option.fromNullable(secret).pipe(
          Option.getOrThrowWith(
            () =>
              new Error(
                "GOOGLE_OAUTH_PROXY_SECRET is required when Google sign-in proxies through the deployed dev backend (local development and APP_STAGE=dev); set the same value in Infisical dev and staging",
              ),
          ),
        ),
      }),
    ),
  );
