import type { RedisError } from "@reintersect/effect/errors";
import type { Passport } from "#schema/passport";
import type { PassportSubject } from "./types";
import { buildScopedKey, RedisClientService } from "@reintersect/effect/services/redis";
import { Effect, Option, Record, Schema } from "effect";
import { PassportSchema } from "#schema/passport";
import {
  PASSPORT_CACHE_TTL,
  PASSPORT_ELIGIBLE_VERDICT_TTL,
  PASSPORT_INELIGIBLE_VERDICT_TTL,
} from "./constants";

const PassportJsonSchema = Schema.parseJson(PassportSchema);

const ELIGIBLE_VERDICT = "1";

const INELIGIBLE_VERDICT = "0";

const VERDICTS: Record.ReadonlyRecord<string, boolean> = {
  [ELIGIBLE_VERDICT]: true,
  [INELIGIBLE_VERDICT]: false,
};

const passportKey = ({ orgId, memberId }: PassportSubject) =>
  `${buildScopedKey("reintersect::{passport}::v1")}::${orgId}::${memberId}`;

const verdictKey = ({ orgId, memberId }: PassportSubject) =>
  `${buildScopedKey("reintersect::{passportEligible}::v1")}::${orgId}::${memberId}`;

const ignoreWriteFailure = (error: RedisError) =>
  Effect.logWarning("The passport cache could not be written", { cause: error.cause._tag });

const readValue = Effect.fn("passport.cache.read")(function* (key: string) {
  const redis = yield* RedisClientService;

  return yield* redis.get(key).pipe(
    Effect.map(Option.fromNullable),
    Effect.catchTag("RedisError", (error) =>
      Effect.logWarning("The passport cache could not be read", { cause: error.cause._tag }).pipe(
        Effect.as(Option.none<string>()),
      ),
    ),
  );
});

export const readCachedPassport = Effect.fn("passport.cache.readPassport")(function* (
  subject: PassportSubject,
) {
  const cached = yield* readValue(passportKey(subject));

  return yield* Effect.transposeMapOption(cached, Schema.decodeUnknown(PassportJsonSchema)).pipe(
    Effect.catchTag("ParseError", () => Effect.succeedNone),
  );
});

export const readCachedVerdict = Effect.fn("passport.cache.readVerdict")(function* (
  subject: PassportSubject,
) {
  const cached = yield* readValue(verdictKey(subject));

  return Option.flatMap(cached, (verdict) => Record.get(VERDICTS, verdict));
});

interface WriteCachedPassportOptions {
  readonly subject: PassportSubject;
  readonly passport: Option.Option<Passport>;
}

export const writeCachedPassport = Effect.fn("passport.cache.write")(function* ({
  subject,
  passport,
}: WriteCachedPassportOptions) {
  const redis = yield* RedisClientService;

  yield* Option.match(passport, {
    onNone: () =>
      redis
        .set(verdictKey(subject), INELIGIBLE_VERDICT, { expire: PASSPORT_INELIGIBLE_VERDICT_TTL })
        .pipe(Effect.asVoid),
    onSome: (value) =>
      Effect.gen(function* () {
        const json = yield* Schema.encode(PassportJsonSchema)(value).pipe(Effect.orDie);

        yield* redis.set(passportKey(subject), json, { expire: PASSPORT_CACHE_TTL });
        yield* redis.set(verdictKey(subject), ELIGIBLE_VERDICT, {
          expire: PASSPORT_ELIGIBLE_VERDICT_TTL,
        });
      }),
  }).pipe(Effect.catchTag("RedisError", ignoreWriteFailure));
});
