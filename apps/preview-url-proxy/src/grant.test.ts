import { expect, it } from "@effect/vitest";
import { Effect, Either, Encoding, Option } from "effect";
import {
  grantKeys,
  openGrant,
  type PreviewGrant,
  type PreviewGrantKeys,
  sealGrant,
  sessionHash,
  viewerKey,
} from "#grant";

const SECRET = "control-secret";
const HOST = "3000-work-example-abcdef.previews.reintersect.com";
const BASE64URL = /^[A-Za-z0-9_-]+$/u;

const GRANT: PreviewGrant = {
  v: 1,
  host: HOST,
  exp: 1_790_000_060_000,
  sth: "ungWv48Bz-pBQUDeXa4iI7ADYaOWF3qctBD_YfIAFa0",
  target: {
    origin: "https://sandbox-one.vercel.run",
    port: 3000,
    protocol: "http",
    secret: "gateway-secret",
  },
  redirectOrigins: [
    {
      port: 5173,
      protocol: "http",
      origin: "https://5173-work-example-abcdef.previews.reintersect.com",
    },
  ],
};

const sealJson = Effect.fn("test.sealJson")(function* (keys: PreviewGrantKeys, json: string) {
  const encoder = new TextEncoder();
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = yield* Effect.promise(() =>
    crypto.subtle.encrypt(
      { name: "AES-GCM", iv, additionalData: encoder.encode(`v1|${HOST}`) },
      keys.seal,
      encoder.encode(json),
    ),
  );

  return Encoding.encodeBase64Url(new Uint8Array([...iv, ...new Uint8Array(ciphertext)]));
});

it.effect("seals a cookie-safe grant that opens to the exact grant", () =>
  Effect.gen(function* () {
    const keys = yield* grantKeys(SECRET);

    const sealed = yield* sealGrant(keys, GRANT);

    expect(sealed).toMatch(BASE64URL);
    expect(yield* openGrant({ keys, value: sealed, host: HOST })).toEqual(Option.some(GRANT));
  }),
);

it.effect("uses a fresh IV for every seal", () =>
  Effect.gen(function* () {
    const keys = yield* grantKeys(SECRET);

    const first = yield* sealGrant(keys, GRANT);
    const second = yield* sealGrant(keys, GRANT);

    expect(first).not.toBe(second);
    expect(yield* openGrant({ keys, value: first, host: HOST })).toEqual(Option.some(GRANT));
    expect(yield* openGrant({ keys, value: second, host: HOST })).toEqual(Option.some(GRANT));
  }),
);

it.effect("rejects a grant opened for another host or with another secret", () =>
  Effect.gen(function* () {
    const keys = yield* grantKeys(SECRET);
    const otherKeys = yield* grantKeys("other-secret");

    const sealed = yield* sealGrant(keys, GRANT);

    expect(
      yield* openGrant({
        keys,
        value: sealed,
        host: "3001-work-example-abcdef.previews.reintersect.com",
      }),
    ).toEqual(Option.none());
    expect(yield* openGrant({ keys: otherKeys, value: sealed, host: HOST })).toEqual(Option.none());
  }),
);

it.effect("rejects every single-byte tamper of the sealed payload", () =>
  Effect.gen(function* () {
    const keys = yield* grantKeys(SECRET);
    const sealed = Either.getOrThrow(Encoding.decodeBase64Url(yield* sealGrant(keys, GRANT)));

    const opened = yield* Effect.forEach(sealed, (_, index) =>
      openGrant({
        keys,
        host: HOST,
        value: Encoding.encodeBase64Url(
          sealed.map((byte, position) => (position === index ? 255 - byte : byte)),
        ),
      }),
    );

    expect(opened).toHaveLength(sealed.length);
    expect(opened.every(Option.isNone)).toBe(true);
  }),
);

it.effect("rejects malformed, short and unauthenticated values", () =>
  Effect.gen(function* () {
    const keys = yield* grantKeys(SECRET);

    const opened = yield* Effect.forEach(
      [
        "",
        "a",
        "not base64url!",
        "abc+/def",
        "AAAA",
        Encoding.encodeBase64Url(new Uint8Array(28)),
        Encoding.encodeBase64Url(new Uint8Array(29)),
        Encoding.encodeBase64Url(crypto.getRandomValues(new Uint8Array(96))),
      ],
      (value) => openGrant({ keys, value, host: HOST }),
    );

    expect(opened.every(Option.isNone)).toBe(true);
  }),
);

it.effect("rejects authenticated payloads that fail the grant schema", () =>
  Effect.gen(function* () {
    const keys = yield* grantKeys(SECRET);

    const control = yield* sealJson(keys, JSON.stringify(GRANT));
    const opened = yield* Effect.forEach(
      [
        "not json",
        JSON.stringify({ ...GRANT, v: 2 }),
        JSON.stringify({ ...GRANT, target: { ...GRANT.target, port: 22 } }),
        JSON.stringify({ ...GRANT, target: { ...GRANT.target, port: "3000" } }),
        JSON.stringify({ ...GRANT, exp: 1.5 }),
        JSON.stringify({ ...GRANT, host: "3001-work-example-abcdef.previews.reintersect.com" }),
        JSON.stringify({ ...GRANT, admin: true }),
      ],
      (json) =>
        sealJson(keys, json).pipe(
          Effect.flatMap((value) => openGrant({ keys, value, host: HOST })),
        ),
    );

    expect(yield* openGrant({ keys, value: control, host: HOST })).toEqual(Option.some(GRANT));
    expect(opened.every(Option.isNone)).toBe(true);
  }),
);

it.effect("hashes session tokens to deterministic unpadded base64url", () =>
  Effect.gen(function* () {
    const known = yield* sessionHash("abc");
    const first = yield* sessionHash("session-token-one");
    const repeat = yield* sessionHash("session-token-one");
    const second = yield* sessionHash("session-token-two");

    expect(known).toBe("ungWv48Bz-pBQUDeXa4iI7ADYaOWF3qctBD_YfIAFa0");
    expect(first).toMatch(BASE64URL);
    expect(first).toHaveLength(43);
    expect(repeat).toBe(first);
    expect(second).not.toBe(first);
  }),
);

it.effect("derives a short viewer key bound to the secret, preview host and session hash", () =>
  Effect.gen(function* () {
    const keys = yield* grantKeys(SECRET);
    const sameSecretKeys = yield* grantKeys(SECRET);
    const otherKeys = yield* grantKeys("other-secret");

    const viewer = yield* viewerKey({ keys, host: HOST, sth: GRANT.sth });

    expect(viewer).toMatch(BASE64URL);
    expect(viewer).toHaveLength(22);
    expect(yield* viewerKey({ keys: sameSecretKeys, host: HOST, sth: GRANT.sth })).toBe(viewer);
    expect(yield* viewerKey({ keys, host: HOST, sth: "another-session-hash" })).not.toBe(viewer);
    expect(yield* viewerKey({ keys: otherKeys, host: HOST, sth: GRANT.sth })).not.toBe(viewer);
    expect(
      yield* viewerKey({
        keys,
        host: "3001-work-example-abcdef.previews.reintersect.com",
        sth: GRANT.sth,
      }),
    ).not.toBe(viewer);
  }),
);
