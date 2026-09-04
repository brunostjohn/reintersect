import { HttpClient, type HttpClientRequest, HttpClientResponse } from "@effect/platform";
import { RequestError } from "@effect/platform/HttpClientError";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService, REINTERSECT_ORG_ID, SANDBOX_ORG_ID } from "@reintersect/database";
import { S3Test } from "@reintersect/effect/test";
import { Effect, Exit, Layer, Option } from "effect";
import { vi } from "vitest";
import { createServerTestLayer } from "#__test__/index";
import { applyDomainLogo, MIN_DOMAIN_LOGO_BYTES } from "#workspaceDomains/domainLogo";

vi.mock("#db", () => ({ createRedis: () => undefined, redis: undefined }));

interface Upstream {
  readonly calls: string[];
  readonly body?: Uint8Array<ArrayBuffer>;
  readonly contentType?: string;
  readonly failure?: boolean;
}

const FAVICON_BYTES = new Uint8Array(MIN_DOMAIN_LOGO_BYTES * 2).fill(7);
const PLACEHOLDER_BYTES = new Uint8Array(64).fill(3);

const stubHttpClient = (upstream: Upstream) =>
  Layer.succeed(
    HttpClient.HttpClient,
    HttpClient.make((request: HttpClientRequest.HttpClientRequest) => {
      upstream.calls.push(request.url);

      if (upstream.failure) {
        return Effect.fail(new RequestError({ request, reason: "Transport" }));
      }

      return Effect.succeed(
        HttpClientResponse.fromWeb(
          request,
          new Response(upstream.body ?? FAVICON_BYTES, {
            headers: { "content-type": upstream.contentType ?? "image/png" },
          }),
        ),
      );
    }),
  );

const createTestLayer = (upstream: Upstream) =>
  Layer.mergeAll(createServerTestLayer({ seed: true }), stubHttpClient(upstream));

const readLogo = Effect.fn("workspaceDomains.testReadLogo")(function* (organizationId: string) {
  const db = yield* PrismaService;

  const organization = yield* db.organization
    .findUnique({ where: { id: organizationId }, select: { logo: true } })
    .pipe(Effect.andThen(Option.fromNullable));

  return Option.fromNullable(organization.logo);
});

describe("applyDomainLogo", () => {
  it.effect("stores the fetched favicon as the workspace logo", () => {
    const upstream: Upstream = { calls: [] };

    return Effect.gen(function* () {
      const s3 = yield* S3Test;

      yield* applyDomainLogo({ organizationId: SANDBOX_ORG_ID, domain: "acme.com" });

      const uploaded = yield* s3.getUploadedFiles;
      const logo = yield* readLogo(SANDBOX_ORG_ID);

      expect(upstream.calls).toEqual(["https://www.google.com/s2/favicons?domain=acme.com&sz=128"]);
      expect(uploaded).toHaveLength(1);
      expect(uploaded[0]?.file).toStrictEqual(FAVICON_BYTES);
      expect(logo).toStrictEqual(Option.some(uploaded[0]?.key));
      expect(Option.getOrThrow(logo)).toMatch(
        new RegExp(`^orgProfiles/${SANDBOX_ORG_ID}/[a-z0-9]+\\.png$`),
      );
    }).pipe(Effect.provide(createTestLayer(upstream)));
  });

  it.effect("ignores the generic placeholder the favicon service falls back to", () => {
    const upstream: Upstream = { calls: [], body: PLACEHOLDER_BYTES };

    return Effect.gen(function* () {
      const s3 = yield* S3Test;

      yield* applyDomainLogo({ organizationId: SANDBOX_ORG_ID, domain: "acme.com" });

      expect(yield* s3.getUploadedFiles).toEqual([]);
      expect(yield* readLogo(SANDBOX_ORG_ID)).toStrictEqual(Option.none());
    }).pipe(Effect.provide(createTestLayer(upstream)));
  });

  it.effect("leaves a workspace that already has a logo alone", () => {
    const upstream: Upstream = { calls: [] };

    return Effect.gen(function* () {
      const s3 = yield* S3Test;

      yield* applyDomainLogo({ organizationId: REINTERSECT_ORG_ID, domain: "acme.com" });

      expect(upstream.calls).toEqual([]);
      expect(yield* s3.getUploadedFiles).toEqual([]);
      expect(yield* readLogo(REINTERSECT_ORG_ID)).toStrictEqual(
        Option.some("reintersect-logo.png"),
      );
    }).pipe(Effect.provide(createTestLayer(upstream)));
  });

  it.effect("swallows an upstream failure", () => {
    const upstream: Upstream = { calls: [], failure: true };

    return Effect.gen(function* () {
      const s3 = yield* S3Test;

      const exit = yield* applyDomainLogo({
        organizationId: SANDBOX_ORG_ID,
        domain: "acme.com",
      }).pipe(Effect.exit);

      expect(exit).toStrictEqual(Exit.void);
      expect(yield* s3.getUploadedFiles).toEqual([]);
      expect(yield* readLogo(SANDBOX_ORG_ID)).toStrictEqual(Option.none());
    }).pipe(Effect.provide(createTestLayer(upstream)));
  });
});
