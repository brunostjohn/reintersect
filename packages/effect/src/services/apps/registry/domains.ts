import type { AppDomainChallengeOptions } from "./types";
import { randomBytes } from "node:crypto";
import { resolveTxt } from "node:dns/promises";
import { Array, Effect, Option, pipe, Schema } from "effect";
import {
  APP_DOMAIN_CHALLENGE_LABEL,
  APP_DOMAIN_CHALLENGE_PREFIX,
  APP_DOMAIN_LOOKUP_TIMEOUT,
  APP_RESERVED_DOMAIN_SUFFIXES,
} from "./constants";
import { AppDomainLookupError } from "./errors";

const DOMAIN_TOKEN_BYTES = 24;
const MISSING_RECORD_CODES = ["ENODATA", "ENOTFOUND"];

const DnsFailureSchema = Schema.Struct({ code: Schema.String });

const isMissingRecord = (cause: unknown) =>
  pipe(
    Schema.decodeUnknownOption(DnsFailureSchema)(cause),
    Option.exists(({ code }) => Array.contains(MISSING_RECORD_CODES, code)),
  );

export class AppDomainResolver extends Effect.Service<AppDomainResolver>()(
  "@reintersect/effect/AppDomainResolver",
  {
    succeed: {
      resolveTxt: Effect.fn("appDomainResolver.resolveTxt")((hostname: string) =>
        Effect.tryPromise(() => resolveTxt(hostname)).pipe(
          Effect.map(Array.map((chunks) => chunks.join(""))),
          Effect.catchIf(
            ({ error }) => isMissingRecord(error),
            () => Effect.succeed(Array.empty<string>()),
          ),
          Effect.mapError(() => new AppDomainLookupError({ hostname, reason: "Unavailable" })),
          Effect.timeoutFail({
            duration: APP_DOMAIN_LOOKUP_TIMEOUT,
            onTimeout: () => new AppDomainLookupError({ hostname, reason: "TimedOut" }),
          }),
        ),
      ),
    },
  },
) {}

export const generateAppDomainToken = Effect.sync(() =>
  randomBytes(DOMAIN_TOKEN_BYTES).toString("base64url"),
);

export const appDomainChallenge = ({ domain, token }: AppDomainChallengeOptions) => ({
  name: `${APP_DOMAIN_CHALLENGE_LABEL}.${domain}`,
  value: `${APP_DOMAIN_CHALLENGE_PREFIX}${token}`,
});

export const isReservedAppDomain = (domain: string) =>
  Array.some(
    APP_RESERVED_DOMAIN_SUFFIXES,
    (suffix) => domain === suffix || domain.endsWith(`.${suffix}`),
  );

export const appDomainChallengeMet = Effect.fn("appRegistry.domainChallengeMet")(function* (
  options: AppDomainChallengeOptions,
) {
  const resolver = yield* AppDomainResolver;

  const challenge = appDomainChallenge(options);
  const records = yield* resolver.resolveTxt(challenge.name);

  return Array.contains(records, challenge.value);
});
