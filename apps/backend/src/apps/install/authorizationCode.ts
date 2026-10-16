import type { IssueAuthorizationCodeOptions } from "./types";
import { createHash, randomBytes } from "node:crypto";
import { PrismaService } from "@reintersect/database";
import { constantTimeEquals } from "@reintersect/effect/utils";
import { hashSecret } from "@reintersect/effect/utils/hashSecret";
import { Clock, Duration, Effect, Option, Redacted } from "effect";

interface ConsumeAuthorizationCodeOptions {
  readonly appId: string;
  readonly code: Redacted.Redacted<string>;
}

interface PkceCheck {
  readonly verifier: string;
  readonly challenge: string;
}

const APP_AUTHORIZATION_CODE_TTL = Duration.minutes(10);

const CODE_BYTES = 32;

const codeHashOf = (code: Redacted.Redacted<string>) => hashSecret(Redacted.value(code));

export const pkceChallengeOf = (verifier: string) =>
  createHash("sha256").update(verifier).digest("base64url");

export const pkceMatches = ({ verifier, challenge }: PkceCheck) =>
  constantTimeEquals(pkceChallengeOf(verifier), challenge);

export const issueAuthorizationCode = Effect.fn("apps.install.issueCode")(function* (
  options: IssueAuthorizationCodeOptions,
) {
  const db = yield* PrismaService;

  const code = Redacted.make(randomBytes(CODE_BYTES).toString("base64url"));
  const now = yield* Clock.currentTimeMillis;

  yield* db.appAuthorizationCode.deleteMany({
    where: { appId: options.appId, expiresAt: { lt: new Date(now) } },
  });
  yield* db.appAuthorizationCode.create({
    data: {
      ...options,
      codeHash: codeHashOf(code),
      expiresAt: new Date(now + Duration.toMillis(APP_AUTHORIZATION_CODE_TTL)),
    },
    select: { id: true },
  });

  return code;
});

export const consumeAuthorizationCode = Effect.fn("apps.install.consumeCode")(function* ({
  appId,
  code,
}: ConsumeAuthorizationCodeOptions) {
  const db = yield* PrismaService;

  const codeHash = codeHashOf(code);
  const now = new Date(yield* Clock.currentTimeMillis);
  const { count } = yield* db.appAuthorizationCode.updateMany({
    where: { codeHash, appId, consumedAt: null, expiresAt: { gt: now } },
    data: { consumedAt: now },
  });

  if (count === 0) return Option.none();

  const grant = yield* db.appAuthorizationCode.findUnique({
    where: { codeHash },
    select: { installId: true, redirectUri: true, codeChallenge: true },
  });

  return Option.fromNullable(grant);
});
