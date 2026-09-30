import type { RedisClientService } from "#services/redis";
import { Array, Clock, Duration, Effect, Option, pipe, Schema } from "effect";

const INFRASTRUCTURE_COOKIES = new Set([
  "__cf_bm",
  "__cflb",
  "__cfruid",
  "__cfseq",
  "__cfwaitingroom",
  "__oailb",
  "_cfuvid",
  "cf_clearance",
  "cf_ob_info",
  "cf_use_ob",
]);
const CHALLENGE_COOKIE_PREFIX = "cf_chl_";
const MILLIS_PER_SECOND = 1000;

export interface StoredCookie {
  readonly name: string;
  readonly value: string;
  readonly expiresAt: number;
}

const StoredCookieRecord = Schema.parseJson(
  Schema.Record({
    key: Schema.String,
    value: Schema.Struct({ value: Schema.String, expiresAt: Schema.Number }),
  }),
);

const isInfrastructureCookie = (name: string) =>
  INFRASTRUCTURE_COOKIES.has(name) || name.startsWith(CHALLENGE_COOKIE_PREFIX);

const attributeValue = (attributes: ReadonlyArray<string>, name: string) =>
  pipe(
    Array.findFirst(attributes, (attribute) => attribute.toLowerCase().startsWith(`${name}=`)),
    Option.map((attribute) => attribute.slice(name.length + 1).trim()),
  );

export const parseSetCookie = (header: string, now: number): Option.Option<StoredCookie> => {
  const [pair = "", ...attributes] = header.split(";").map((part) => part.trim());
  const separator = pair.indexOf("=");

  if (separator <= 0) return Option.none();

  const name = pair.slice(0, separator).trim();

  if (!isInfrastructureCookie(name)) return Option.none();

  const maxAge = pipe(
    attributeValue(attributes, "max-age"),
    Option.map(Number),
    Option.filter(Number.isFinite),
    Option.map((seconds) => now + seconds * MILLIS_PER_SECOND),
  );
  const expires = pipe(
    attributeValue(attributes, "expires"),
    Option.map(Date.parse),
    Option.filter(Number.isFinite),
  );

  return pipe(
    Option.orElse(maxAge, () => expires),
    Option.map((expiresAt) => ({ name, value: pair.slice(separator + 1).trim(), expiresAt })),
  );
};

export interface CodexCookieJar {
  readonly read: Effect.Effect<ReadonlyArray<StoredCookie>>;
  readonly store: (cookies: ReadonlyArray<StoredCookie>) => Effect.Effect<void>;
}

const live = (cookies: Iterable<StoredCookie>, now: number) =>
  Array.filter(Array.fromIterable(cookies), (cookie) => cookie.expiresAt > now);

const merge = (current: ReadonlyArray<StoredCookie>, incoming: ReadonlyArray<StoredCookie>) =>
  new Map(
    Array.map([...current, ...incoming], (cookie) => [cookie.name, cookie] as const),
  ).values();

export const memoryCookieJar = (): CodexCookieJar => {
  const cookies = new Map<string, StoredCookie>();

  return {
    read: Effect.map(Clock.currentTimeMillis, (now) => live(cookies.values(), now)),
    store: (incoming) =>
      Effect.sync(() => {
        for (const cookie of incoming) cookies.set(cookie.name, cookie);
      }),
  };
};

export const conversationCookieJarKey = (conversationId: string, accountRowId: string) =>
  `reintersect::codex::cookies::{${conversationId}}::${accountRowId}`;

export interface ConversationCookieJarOptions {
  readonly redis: RedisClientService;
  readonly conversationId: string;
  readonly accountRowId: string;
}

export const conversationCookieJar = ({
  redis,
  conversationId,
  accountRowId,
}: ConversationCookieJarOptions): CodexCookieJar => {
  const key = conversationCookieJarKey(conversationId, accountRowId);
  const unavailable = (error: unknown) =>
    Effect.logWarning("The Codex cookie jar was unavailable").pipe(
      Effect.annotateLogs({ conversationId, accountRowId, error }),
    );
  const decode = (raw: string | null, now: number): ReadonlyArray<StoredCookie> =>
    pipe(
      Option.fromNullable(raw),
      Option.flatMap(Schema.decodeOption(StoredCookieRecord)),
      Option.map((record) =>
        live(
          Object.entries(record).map(([name, { value, expiresAt }]) => ({
            name,
            value,
            expiresAt,
          })),
          now,
        ),
      ),
      Option.getOrElse(() => []),
    );
  const encode = (cookies: ReadonlyArray<StoredCookie>) =>
    Schema.encodeSync(StoredCookieRecord)(
      Object.fromEntries(
        cookies.map(({ name, value, expiresAt }) => [name, { value, expiresAt }] as const),
      ),
    );
  const read = Effect.gen(function* () {
    const now = yield* Clock.currentTimeMillis;

    return decode(yield* redis.get(key), now);
  }).pipe(
    Effect.catchTag("RedisError", (error) =>
      Effect.as(unavailable(error), [] as ReadonlyArray<StoredCookie>),
    ),
    Effect.withSpan("codex.cookieJar.read"),
  );
  const store = Effect.fn("codex.cookieJar.store")(
    function* (incoming: ReadonlyArray<StoredCookie>) {
      const now = yield* Clock.currentTimeMillis;
      const cookies = live(merge(yield* read, incoming), now);
      const expiresAt = Math.max(now, ...cookies.map((cookie) => cookie.expiresAt));

      yield* redis
        .set(key, encode(cookies), {
          expire: Duration.seconds(Math.ceil((expiresAt - now) / MILLIS_PER_SECOND)),
        })
        .pipe(Effect.when(() => cookies.length > 0));
    },
    Effect.asVoid,
    Effect.catchTag("RedisError", unavailable),
  );

  return { read, store };
};
