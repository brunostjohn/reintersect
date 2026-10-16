import type { InstallSession } from "./handlerClient";
import type { AppCredentials, InstallTokens } from "./installTokens";
import {
  REINTERSECT_APP_HOSTED_ENV,
  REINTERSECT_APP_HOSTED_ENV_VALUE,
  REINTERSECT_APP_INSTALL_REQUEST_HEADER,
} from "@reintersect/api/apps/runtime";
import { Config, Data, Effect, Option, Redacted } from "effect";
import { ReintersectAppConfigurationError } from "./errors";
import { InstallAuth } from "./handlerClient";
import { InstallTokenKey } from "./installTokens";
import { apiBaseUrl } from "./paths";

export { apiBaseUrl };

export const CLIENT_ID_VARIABLE = "REINTERSECT_APP_CLIENT_ID";
const CLIENT_SECRET_VARIABLE = "REINTERSECT_APP_CLIENT_SECRET";
export const HOSTED_VARIABLE = REINTERSECT_APP_HOSTED_ENV;

export const missingCredentials = () =>
  new ReintersectAppConfigurationError({
    message: `Set ${CLIENT_ID_VARIABLE} and ${CLIENT_SECRET_VARIABLE} to act for an install.`,
    variable: CLIENT_SECRET_VARIABLE,
  });

const appCredentials = Effect.all({
  clientId: Config.nonEmptyString(CLIENT_ID_VARIABLE),
  clientSecret: Config.redacted(Config.nonEmptyString(CLIENT_SECRET_VARIABLE)),
}).pipe(Effect.option);

export const hostedRuntime = Config.literal(REINTERSECT_APP_HOSTED_ENV_VALUE)(HOSTED_VARIABLE).pipe(
  Effect.option,
  Effect.map(Option.isSome),
);

export type InstallAuthSource = Data.TaggedEnum<{
  Hosted: Record<never, never>;
  Minted: { readonly credentials: AppCredentials };
  Missing: Record<never, never>;
}>;

const InstallAuthSource = Data.taggedEnum<InstallAuthSource>();

export const installAuthSource = Effect.fn("ReintersectApp.installAuthSource")(function* (
  credentials: Option.Option<AppCredentials>,
) {
  if (Option.isSome(credentials))
    return InstallAuthSource.Minted({ credentials: credentials.value });
  if (yield* hostedRuntime) return InstallAuthSource.Hosted();

  return Option.match(yield* appCredentials, {
    onNone: () => InstallAuthSource.Missing(),
    onSome: (found) => InstallAuthSource.Minted({ credentials: found }),
  });
});

export interface InstallSessionsOptions {
  readonly source: InstallAuthSource;
  readonly tokens: InstallTokens;
  readonly baseUrl: string;
}

export const installSessions =
  ({ source, tokens, baseUrl }: InstallSessionsOptions) =>
  (installId: string): InstallSession => ({
    installId,
    baseUrl,
    auth: InstallAuthSource.$match(source, {
      Hosted: () => InstallAuth.Hosted(),
      Minted: ({ credentials }) => {
        const key = new InstallTokenKey({ ...credentials, baseUrl, installId });

        return InstallAuth.ClientCredentials({
          accessToken: tokens.get(key),
          invalidate: tokens.invalidate(key),
        });
      },
      Missing: () =>
        InstallAuth.ClientCredentials({
          accessToken: Effect.fail(missingCredentials()),
          invalidate: Effect.void,
        }),
    }),
  });

export const installHeaders = (session: InstallSession) =>
  InstallAuth.$match(session.auth, {
    Delivery: ({ token }) => Effect.succeed({ authorization: `Bearer ${Redacted.value(token)}` }),
    ClientCredentials: ({ accessToken }) =>
      Effect.map(accessToken, ({ token }) => ({
        authorization: `Bearer ${Redacted.value(token)}`,
      })),
    Hosted: () => Effect.succeed({ [REINTERSECT_APP_INSTALL_REQUEST_HEADER]: session.installId }),
  });

export const installTokenRejected = (session: InstallSession) =>
  InstallAuth.$match(session.auth, {
    Delivery: () => Effect.void,
    ClientCredentials: ({ invalidate }) => invalidate,
    Hosted: () => Effect.void,
  });
