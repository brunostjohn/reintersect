import type { ReintersectAuthInfo, VerifyReintersectTokenOptions } from "./types";
import { Effect, Either, Option } from "effect";
import { apiBaseUrl } from "#app/paths";
import { makeKeyring } from "./jwks";
import { bearerOf, verifyCallToken } from "./token";

const assertAudience = (audience: string) => {
  if (Either.isLeft(Either.try(() => new URL(audience)))) {
    throw new TypeError(
      `verifyReintersectToken needs an absolute audience URL (got "${audience}").`,
    );
  }
  return audience;
};

export const verifyReintersectToken = (options: VerifyReintersectTokenOptions) => {
  const audience = assertAudience(options.audience);
  const keyring = Effect.runSync(makeKeyring(options.fetch));
  const issuer = Option.match(Option.fromNullable(options.issuer), {
    onNone: () => apiBaseUrl,
    onSome: (configured) => Effect.succeed(configured.replace(/\/+$/u, "")),
  });

  return (request: Request, bearer?: string): Promise<ReintersectAuthInfo | undefined> =>
    Effect.runPromise(
      Effect.transposeMapOption(
        Option.orElse(Option.fromNullable(bearer), () => bearerOf(request)),
        (token) =>
          Effect.flatMap(issuer, (resolved) =>
            verifyCallToken({
              token,
              audience,
              issuer: resolved,
              keyring,
              appId: options.appId,
            }),
          ).pipe(
            Effect.catchTag("ReintersectTokenInvalidError", ({ reason }) =>
              Effect.logWarning("Rejected a Reintersect token", { reason }).pipe(
                Effect.as(undefined),
              ),
            ),
          ),
      ).pipe(Effect.map(Option.getOrUndefined)),
    );
};
