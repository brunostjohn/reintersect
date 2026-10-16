import { describe, expect, it } from "@effect/vitest";
import { Cause, Effect, Exit, Layer, Option } from "effect";
import { LinkDnsError } from "#errors/linkFetch";
import {
  assertPublicUrl,
  isBlockedHostname,
  isPublicAddress,
  LinkDnsResolver,
} from "#services/linkFetch/ssrfGuard";

const resolverLayer = (lookup: (hostname: string) => Effect.Effect<string[], LinkDnsError>) =>
  Layer.succeed(LinkDnsResolver, LinkDnsResolver.make({ lookup }));

const resolvingTo = (addresses: Readonly<Record<string, ReadonlyArray<string>>>) =>
  resolverLayer((hostname) => Effect.succeed([...(addresses[hostname] ?? [])]));

const failureOf = <A, E>(exit: Exit.Exit<A, E>) =>
  Exit.isFailure(exit) ? Option.getOrUndefined(Cause.failureOption(exit.cause)) : undefined;

describe("isPublicAddress", () => {
  it.each([
    "0.0.0.0",
    "0.1.2.3",
    "10.0.0.1",
    "100.64.0.1",
    "100.127.255.255",
    "127.0.0.1",
    "169.254.169.254",
    "172.16.0.1",
    "172.31.255.255",
    "192.0.0.1",
    "192.168.1.1",
    "198.18.0.1",
    "198.19.255.255",
    "224.0.0.1",
    "240.0.0.1",
    "255.255.255.255",
    "::",
    "::1",
    "fc00::1",
    "fd12:3456::1",
    "fe80::1",
    "febf::1",
    "ff02::1",
    "::ffff:127.0.0.1",
    "::ffff:10.0.0.1",
    "::ffff:7f00:1",
    "::FFFF:A00:1",
    "::7f00:1",
    "::a00:1",
    "::0.0.0.2",
    "64:ff9b::7f00:1",
    "64:ff9b::127.0.0.1",
    "2002:7f00:1::",
    "2002:a00:1::1",
    "2001:db8::1",
    "fec0::1",
    "feff::1",
    "64:ff9b:1::808:808",
    "2001::1",
    "2001:0:4136:e378:8000:63bf:3fff:fdd2",
    "::ffff:0:808:808",
    "100::1",
    "example.com",
    "",
    "1.2.3",
    "999.1.1.1",
  ])("blocks %s", (address) => {
    expect(isPublicAddress(address)).toBe(false);
  });

  it.each([
    "93.184.216.34",
    "1.1.1.1",
    "2606:4700:4700::1111",
    "64:ff9b::101:101",
    "2002:101:101::",
    "100.63.255.255",
    "100.128.0.1",
    "172.15.0.1",
    "172.32.0.1",
    "192.0.1.1",
    "198.17.0.1",
    "198.20.0.1",
    "223.255.255.255",
    "2606:2800:220:1:248:1893:25c8:1946",
    "2001:4860:4860::8888",
    "::ffff:93.184.216.34",
  ])("allows %s", (address) => {
    expect(isPublicAddress(address)).toBe(true);
  });
});

describe("isBlockedHostname", () => {
  it.each([
    "localhost",
    "LOCALHOST",
    "localhost.",
    "printer.local",
    "db.internal",
    "app.localhost",
    "router.home.arpa",
  ])("blocks %s", (hostname) => {
    expect(isBlockedHostname(hostname)).toBe(true);
  });

  it.each(["example.com", "localhosting.com", "internal.example.com", "local.example.com"])(
    "allows %s",
    (hostname) => {
      expect(isBlockedHostname(hostname)).toBe(false);
    },
  );
});

describe("assertPublicUrl", () => {
  it.effect("passes a host whose addresses are all public and returns them for pinning", () =>
    Effect.gen(function* () {
      const addresses = yield* assertPublicUrl(new URL("https://example.com/a"));
      const literal = yield* assertPublicUrl(new URL("https://[2606:4700::1111]/a"));

      expect(addresses).toEqual(["93.184.216.34", "2606:2800::1"]);
      expect(literal).toEqual(["2606:4700::1111"]);
    }).pipe(Effect.provide(resolvingTo({ "example.com": ["93.184.216.34", "2606:2800::1"] }))),
  );

  it.effect("blocks a host whose addresses are private", () =>
    Effect.gen(function* () {
      const exit = yield* assertPublicUrl(new URL("https://example.com/a")).pipe(Effect.exit);

      expect(failureOf(exit)).toMatchObject({ _tag: "LinkBlockedError", host: "example.com" });
    }).pipe(Effect.provide(resolvingTo({ "example.com": ["10.0.0.5"] }))),
  );

  it.effect("blocks a host whose addresses mix public and private", () =>
    Effect.gen(function* () {
      const exit = yield* assertPublicUrl(new URL("https://example.com/a")).pipe(Effect.exit);

      expect(failureOf(exit)).toMatchObject({ _tag: "LinkBlockedError", host: "example.com" });
    }).pipe(Effect.provide(resolvingTo({ "example.com": ["93.184.216.34", "127.0.0.1"] }))),
  );

  it.effect("blocks a host that resolves to nothing", () =>
    Effect.gen(function* () {
      const exit = yield* assertPublicUrl(new URL("https://example.com/a")).pipe(Effect.exit);

      expect(failureOf(exit)).toMatchObject({ _tag: "LinkBlockedError", host: "example.com" });
    }).pipe(Effect.provide(resolvingTo({}))),
  );

  it.effect("blocks a hostname that never leaves the machine", () =>
    Effect.gen(function* () {
      const exit = yield* assertPublicUrl(new URL("http://db.internal/a")).pipe(Effect.exit);

      expect(failureOf(exit)).toMatchObject({ _tag: "LinkBlockedError", host: "db.internal" });
    }).pipe(
      Effect.provide(
        resolverLayer(() => Effect.die("the resolver must not be asked for a blocked hostname")),
      ),
    ),
  );

  it.effect("passes a public IP literal without resolving it", () =>
    assertPublicUrl(new URL("https://93.184.216.34/a")).pipe(
      Effect.provide(
        resolverLayer(() => Effect.die("the resolver must not be asked for an IP literal")),
      ),
    ),
  );

  it.effect("blocks a private IPv6 literal", () =>
    Effect.gen(function* () {
      const exit = yield* assertPublicUrl(new URL("http://[::1]/a")).pipe(Effect.exit);

      expect(failureOf(exit)).toMatchObject({ _tag: "LinkBlockedError", host: "::1" });
    }).pipe(
      Effect.provide(
        resolverLayer(() => Effect.die("the resolver must not be asked for an IP literal")),
      ),
    ),
  );

  it.effect("surfaces a resolver failure", () =>
    Effect.gen(function* () {
      const exit = yield* assertPublicUrl(new URL("https://example.com/a")).pipe(Effect.exit);

      expect(failureOf(exit)).toMatchObject({ _tag: "LinkDnsError", host: "example.com" });
    }).pipe(
      Effect.provide(
        resolverLayer((hostname) =>
          Effect.fail(new LinkDnsError({ host: hostname, message: "no answer" })),
        ),
      ),
    ),
  );
});
