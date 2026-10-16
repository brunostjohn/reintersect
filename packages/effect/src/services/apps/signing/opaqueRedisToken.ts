import { randomBytes } from "node:crypto";
import { Clock, Duration, Effect, Option, Redacted, Schema } from "effect";
import { RedisClientService } from "#services/redis";
import { hashSecret } from "#utils/hashSecret";

interface OpaqueRedisTokenOptions<A> {
  readonly name: string;
  readonly prefix: string;
  readonly bytes: number;
  readonly keyOf: (tokenHash: string) => string;
  readonly grantSchema: Schema.Schema<A, string>;
}

export interface IssueOpaqueRedisTokenOptions<A> {
  readonly grant: A;
  readonly lifetime: Duration.Duration;
}

export const opaqueRedisToken = <A>({
  name,
  prefix,
  bytes,
  keyOf,
  grantSchema,
}: OpaqueRedisTokenOptions<A>) => {
  const tokenKey = (token: Redacted.Redacted<string>) => keyOf(hashSecret(Redacted.value(token)));

  return {
    isToken: (token: Redacted.Redacted<string>) => Redacted.value(token).startsWith(prefix),
    issue: Effect.fn(`${name}.issueToken`)(function* ({
      grant,
      lifetime,
    }: IssueOpaqueRedisTokenOptions<A>) {
      const redis = yield* RedisClientService;

      const token = Redacted.make(`${prefix}${randomBytes(bytes).toString("base64url")}`);
      const encoded = yield* Schema.encode(grantSchema)(grant).pipe(Effect.orDie);
      const nowMs = yield* Clock.currentTimeMillis;

      yield* redis.set(tokenKey(token), encoded, { expire: lifetime });

      return { token, expiresAt: new Date(nowMs + Duration.toMillis(lifetime)) };
    }),
    read: Effect.fn(`${name}.readToken`)(function* (token: Redacted.Redacted<string>) {
      const redis = yield* RedisClientService;

      const stored = yield* redis.get(tokenKey(token));

      if (stored === null) return Option.none<A>();

      return yield* Schema.decodeUnknown(grantSchema)(stored).pipe(Effect.option);
    }),
    revoke: Effect.fn(`${name}.revokeToken`)(function* (token: Redacted.Redacted<string>) {
      const redis = yield* RedisClientService;

      yield* redis.delete(tokenKey(token));
    }),
  };
};
