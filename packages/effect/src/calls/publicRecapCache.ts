import type { PublicRecapAccess, PublicRecapChrome } from "#types/publicRecap";
import { Array, type Duration, Effect, Schema } from "effect";
import { RedisClientService } from "#services/redis";
import { PublicRecapAccessSchema, PublicRecapChromeSchema } from "#types/publicRecap";
import {
  forgetPublicToken,
  readPublicCache,
  trackedPublicTokens,
  trackPublicToken,
  writePublicCache,
} from "./publicCache";
import {
  PUBLIC_RECAP_CACHE_TTL,
  publicRecapChromeKey,
  publicRecapPathsKey,
  publicRecapTokenKey,
} from "./publicRecapKeys";
import { hashSecret } from "./secrets";

const ChromeJson = Schema.parseJson(PublicRecapChromeSchema);

const AccessJson = Schema.parseJson(PublicRecapAccessSchema);

export const readCachedPublicRecapChrome = (callId: string) =>
  readPublicCache({ key: publicRecapChromeKey(callId), schema: ChromeJson });

export interface CachePublicRecapChromeOptions {
  readonly callId: string;
  readonly chrome: PublicRecapChrome;
}

export const cachePublicRecapChrome = Effect.fn("calls.publicRecap.cacheChrome")(function* ({
  callId,
  chrome,
}: CachePublicRecapChromeOptions) {
  const json = yield* Schema.encode(ChromeJson)(chrome).pipe(Effect.orDie);

  yield* writePublicCache({ key: publicRecapChromeKey(callId), json, ttl: PUBLIC_RECAP_CACHE_TTL });
});

export const readCachedPublicRecapAccess = (tokenHash: string) =>
  readPublicCache({ key: publicRecapTokenKey(tokenHash), schema: AccessJson });

export interface CachePublicRecapAccessOptions {
  readonly tokenHash: string;
  readonly access: PublicRecapAccess;
  readonly ttl: Duration.Duration;
}

export const cachePublicRecapAccess = Effect.fn("calls.publicRecap.cacheAccess")(function* ({
  tokenHash,
  access,
  ttl,
}: CachePublicRecapAccessOptions) {
  const json = yield* Schema.encode(AccessJson)(access).pipe(Effect.orDie);

  yield* writePublicCache({ key: publicRecapTokenKey(tokenHash), json, ttl });
});

export interface TrackPublicRecapPathOptions {
  readonly callId: string;
  readonly token: string;
}

export const trackPublicRecapPath = ({ callId, token }: TrackPublicRecapPathOptions) =>
  trackPublicToken({ key: publicRecapPathsKey(callId), token });

export const trackedPublicRecapTokens = (callId: string) =>
  trackedPublicTokens(publicRecapPathsKey(callId));

export const forgetPublicRecapPath = ({ callId, token }: TrackPublicRecapPathOptions) =>
  forgetPublicToken({ key: publicRecapPathsKey(callId), token });

export const forgetPublicRecapToken = Effect.fn("calls.publicRecap.forgetToken")(function* (
  tokenHash: string,
) {
  const redis = yield* RedisClientService;

  yield* redis.delete(publicRecapTokenKey(tokenHash));
});

export const evictPublicRecap = Effect.fn("calls.publicRecap.evict")(function* (callId: string) {
  const redis = yield* RedisClientService;

  const tokens = yield* trackedPublicRecapTokens(callId);

  yield* redis.unlink([
    publicRecapChromeKey(callId),
    ...Array.map(tokens, (token) => publicRecapTokenKey(hashSecret(token))),
  ]);

  return tokens;
});
