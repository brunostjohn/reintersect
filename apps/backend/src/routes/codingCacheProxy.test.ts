import { createHash } from "node:crypto";
import { HttpLayerRouter } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { codingCacheProxyUrl } from "@reintersect/effect/utils";
import { ConfigProvider, Context, Effect, Layer } from "effect";
import {
  authorizedAttachmentRequest,
  authorizedCacheRequest,
  CodingCacheProxy,
  proxyAudienceUrl,
  proxyRequestHeaders,
  proxyResponseHeaders,
  requestTargetsStorageEndpoint,
  trustedSandboxProxyIdentity,
} from "./codingCacheProxy";

const ORGANIZATION_ID = "org-1";
const PREFIX = `v1/${createHash("sha256").update(JSON.stringify(ORGANIZATION_ID)).digest("hex").slice(0, 32)}`;

const authorized = (url: string, method = "GET") =>
  authorizedCacheRequest({
    bucket: "cache-bucket",
    method,
    organizationId: ORGANIZATION_ID,
    url: new URL(url),
  });

const prismaContext = Context.make(PrismaService, {
  memberAgentConversationCodingSandbox: {
    findUnique: () => Effect.succeed(null),
  },
} as never);

const configured = ConfigProvider.fromMap(
  new Map([
    ["CODING_CACHE_R2_ACCESS_KEY_ID", "access-key"],
    ["CODING_CACHE_R2_SECRET_ACCESS_KEY", "secret-key"],
    ["CODING_CACHE_R2_ENDPOINT", "https://example.r2.cloudflarestorage.com"],
    ["CODING_CACHE_R2_BUCKET_NAME", "cache-bucket"],
    ["APP_ENV", "production"],
    ["APP_STAGE", "dev"],
    ["VERCEL_SANDBOX_PROJECT_ID", "project-1"],
    ["VERCEL_TEAM_ID", "team-1"],
  ]),
);

describe("sandbox proxy identity", () => {
  const expected = {
    expectedProjectId: "project-1",
    expectedTeamId: "team-1",
  };

  it("accepts the configured team and project", () => {
    expect(
      trustedSandboxProxyIdentity({
        ...expected,
        actualProjectId: "project-1",
        actualTeamId: "team-1",
      }),
    ).toBe(true);
  });

  it("rejects another team or project", () => {
    expect(
      trustedSandboxProxyIdentity({
        ...expected,
        actualProjectId: "other-project",
        actualTeamId: "team-1",
      }),
    ).toBe(false);
    expect(
      trustedSandboxProxyIdentity({
        ...expected,
        actualProjectId: "project-1",
        actualTeamId: "other-team",
      }),
    ).toBe(false);
  });
});

describe("proxy storage endpoint", () => {
  it("requires the reconstructed request to target the configured R2 origin", () => {
    const endpoint = new URL("https://account.r2.cloudflarestorage.com");

    expect(
      requestTargetsStorageEndpoint(
        new URL("https://account.r2.cloudflarestorage.com/bucket/key"),
        endpoint,
      ),
    ).toBe(true);
    expect(
      requestTargetsStorageEndpoint(
        new URL("https://other.r2.cloudflarestorage.com/bucket/key"),
        endpoint,
      ),
    ).toBe(false);
  });
});

describe("proxy audience URL", () => {
  it("uses the ngrok forwarded origin only in local development", () => {
    const request = new Request("http://localhost/coding-cache-proxy/cache-bucket/key", {
      headers: {
        "x-forwarded-host": "example.ngrok.app",
        "x-forwarded-proto": "https",
      },
    });

    expect(proxyAudienceUrl(request, "development").toString()).toBe(
      "https://example.ngrok.app/coding-cache-proxy",
    );
    expect(proxyAudienceUrl(request, "production").toString()).toBe(codingCacheProxyUrl);
  });

  it("rejects a non-HTTPS forwarded origin", () => {
    const request = new Request("http://localhost/coding-cache-proxy/cache-bucket/key", {
      headers: {
        "x-forwarded-host": "example.ngrok.app",
        "x-forwarded-proto": "http",
      },
    });

    expect(proxyAudienceUrl(request, "development").toString()).toBe(codingCacheProxyUrl);
  });
});

const runRequest = (request: Request, provider: ConfigProvider.ConfigProvider) =>
  Effect.acquireUseRelease(
    Effect.sync(() =>
      HttpLayerRouter.toWebHandler(
        Layer.mergeAll(HttpLayerRouter.addAll([CodingCacheProxy])).pipe(
          Layer.provide(Layer.setConfigProvider(provider)),
        ),
        { disableLogger: true },
      ),
    ),
    ({ handler }) => Effect.promise(() => handler(request, prismaContext)),
    ({ dispose }) => Effect.promise(dispose),
  );

describe("coding cache proxy authorization", () => {
  const cacheObject = `https://host/cache-bucket/${PREFIX}/repo/cache.tar.gz`;

  it("allows read and write object requests inside the workspace prefix", () => {
    expect(authorized(cacheObject)).toBe(true);
    expect(authorized(cacheObject, "HEAD")).toBe(true);
    expect(authorized(cacheObject, "PUT")).toBe(true);
    expect(authorized(cacheObject, "DELETE")).toBe(true);
  });

  it("allows the multipart upload dance inside the workspace prefix", () => {
    expect(authorized(`${cacheObject}?uploads`, "POST")).toBe(true);
    expect(authorized(`${cacheObject}?partNumber=1&uploadId=abc`, "PUT")).toBe(true);
    expect(authorized(`${cacheObject}?uploadId=abc`, "POST")).toBe(true);
    expect(authorized(cacheObject, "POST")).toBe(false);
  });

  it("rejects objects in another workspace prefix", () => {
    expect(
      authorized("https://host/cache-bucket/v1/0000000000000000000000000000dead/x.tar.gz"),
    ).toBe(false);
    expect(
      authorized("https://host/cache-bucket/v1/0000000000000000000000000000dead/x", "PUT"),
    ).toBe(false);
    expect(authorized(`https://host/cache-bucket/v2/${PREFIX.slice(3)}/x.tar.gz`)).toBe(false);
  });

  it("rejects other buckets", () => {
    expect(authorized(`https://host/other-bucket/${PREFIX}/cache.tar.gz`)).toBe(false);
  });

  it("allows listing only within the workspace prefix", () => {
    expect(authorized(`https://host/cache-bucket?list-type=2&prefix=${PREFIX}/`)).toBe(true);
    expect(
      authorized(
        `https://host/cache-bucket?list-type=2&prefix=${PREFIX}/&continuation-token=t&max-keys=1000`,
      ),
    ).toBe(true);
    expect(authorized("https://host/cache-bucket?list-type=2&prefix=v1/")).toBe(false);
    expect(authorized("https://host/cache-bucket?list-type=2")).toBe(false);
    expect(authorized("https://host/cache-bucket?max-keys=1000")).toBe(false);
    expect(authorized(`https://host/cache-bucket?prefix=${PREFIX}/&max-keys=1000`)).toBe(false);
  });

  it("allows the bare bucket probe used by the mount", () => {
    expect(authorized("https://host/cache-bucket", "HEAD")).toBe(true);
    expect(authorized("https://host/cache-bucket?location=")).toBe(true);
  });

  it("rejects bucket level operations outside the allowlist", () => {
    expect(authorized("https://host/cache-bucket")).toBe(false);
    expect(authorized("https://host/cache-bucket?delete", "POST")).toBe(false);
    expect(authorized("https://host/cache-bucket?uploads")).toBe(false);
    expect(authorized("https://host/cache-bucket?versions")).toBe(false);
    expect(authorized("https://host/cache-bucket?acl")).toBe(false);
    expect(authorized("https://host/cache-bucket?policy")).toBe(false);
    expect(authorized("https://host/cache-bucket?tagging")).toBe(false);
  });
});

describe("attachment proxy authorization", () => {
  const authorizedAttachment = (url: string, method = "GET") =>
    authorizedAttachmentRequest({
      bucket: "attachment-bucket",
      conversationId: "conversation-1",
      method,
      organizationId: ORGANIZATION_ID,
      url: new URL(url),
    });

  it("allows read-only access inside the conversation prefix", () => {
    expect(
      authorizedAttachment(
        "https://host/attachment-bucket/org-1/conversation-1/message-1/image.png",
      ),
    ).toBe(true);
    expect(
      authorizedAttachment(
        "https://host/attachment-bucket?list-type=2&prefix=org-1/conversation-1/",
      ),
    ).toBe(true);
  });

  it("allows the bare bucket probe used by the mount", () => {
    expect(authorizedAttachment("https://host/attachment-bucket", "HEAD")).toBe(true);
    expect(authorizedAttachment("https://host/attachment-bucket?location=")).toBe(true);
  });

  it("rejects a bare bucket listing that would enumerate every organization", () => {
    expect(authorizedAttachment("https://host/attachment-bucket")).toBe(false);
    expect(authorizedAttachment("https://host/attachment-bucket?list-type=2")).toBe(false);
    expect(authorizedAttachment("https://host/attachment-bucket?list-type=2&prefix=org-2/")).toBe(
      false,
    );
  });

  it("rejects writes, unfinished objects, and cross-conversation paths", () => {
    const ownObject = "https://host/attachment-bucket/org-1/conversation-1/message-1/image.png";

    expect(authorizedAttachment(ownObject, "PUT")).toBe(false);
    expect(authorizedAttachment(ownObject, "POST")).toBe(false);
    expect(authorizedAttachment(ownObject, "DELETE")).toBe(false);
    expect(
      authorizedAttachment(
        "https://host/attachment-bucket/unfinished/org-1/conversation-1/message-1/image.png",
      ),
    ).toBe(false);
    expect(
      authorizedAttachment(
        "https://host/attachment-bucket/org-1/conversation-2/message-1/image.png",
      ),
    ).toBe(false);
  });

  it("rejects response header overrides on a conversation object", () => {
    expect(
      authorizedAttachment(
        "https://host/attachment-bucket/org-1/conversation-1/message-1/x.png?response-content-disposition=attachment",
      ),
    ).toBe(false);
  });
});

describe("proxy request headers", () => {
  const HOST = "example.r2.cloudflarestorage.com";

  it("forwards only the signed allowlist", () => {
    const headers = proxyRequestHeaders(
      new Request("https://host/cache-bucket/key", {
        method: "PUT",
        body: "payload",
        headers: {
          "content-length": "7",
          "content-type": "application/octet-stream",
          range: "bytes=0-1",
          "x-amz-copy-source": "other-bucket/secret.tar.gz",
          "x-amz-acl": "public-read",
          "x-amz-date": "20240101T000000Z",
        },
      }),
      HOST,
    );

    expect(headers.host).toBe(HOST);
    expect(headers["x-amz-content-sha256"]).toBe("UNSIGNED-PAYLOAD");
    expect(headers["content-type"]).toBe("application/octet-stream");
    expect(headers["content-length"]).toBeUndefined();
    expect(headers.range).toBe("bytes=0-1");
    expect(headers["x-amz-copy-source"]).toBeUndefined();
    expect(headers["x-amz-acl"]).toBeUndefined();
    expect(headers["x-amz-date"]).toBeUndefined();
  });

  it("keeps the chunked upload headers mountpoint sends", () => {
    const headers = proxyRequestHeaders(
      new Request("https://host/cache-bucket/key", {
        method: "PUT",
        body: "payload",
        headers: {
          "x-amz-content-sha256": "STREAMING-UNSIGNED-PAYLOAD-TRAILER",
          "x-amz-decoded-content-length": "7",
          "x-amz-trailer": "x-amz-checksum-crc32",
        },
      }),
      HOST,
    );

    expect(headers["x-amz-content-sha256"]).toBe("STREAMING-UNSIGNED-PAYLOAD-TRAILER");
    expect(headers["x-amz-decoded-content-length"]).toBe("7");
    expect(headers["x-amz-trailer"]).toBe("x-amz-checksum-crc32");
  });
});

describe("proxy response headers", () => {
  it("removes decoded compression and hop-by-hop framing", () => {
    const response = new Response("decoded", {
      headers: {
        "content-encoding": "gzip",
        "content-length": "4",
        "content-type": "application/xml",
        "transfer-encoding": "chunked",
      },
    });
    const headers = proxyResponseHeaders(response);

    expect(headers.get("content-encoding")).toBeNull();
    expect(headers.get("content-length")).toBeNull();
    expect(headers.get("transfer-encoding")).toBeNull();
    expect(headers.get("content-type")).toBe("application/xml");
  });

  it("preserves the length of identity-encoded responses", () => {
    const response = new Response("decoded", {
      headers: { "content-length": "7", "content-type": "application/octet-stream" },
    });
    const headers = proxyResponseHeaders(response);

    expect(headers.get("content-length")).toBe("7");
  });
});

describe("coding cache proxy route", () => {
  it.effect("hides the route when the cache is not configured", () =>
    Effect.gen(function* () {
      const response = yield* runRequest(
        new Request("http://localhost/coding-cache-proxy/cache-bucket/key", { method: "GET" }),
        ConfigProvider.fromMap(new Map()),
      );

      expect(response.status).toBe(404);
    }),
  );

  it.effect("hides the route when storage credentials are incomplete", () =>
    Effect.gen(function* () {
      const provider = ConfigProvider.fromMap(
        new Map([
          ["CODING_CACHE_R2_ACCESS_KEY_ID", "access-key"],
          ["CODING_CACHE_R2_ENDPOINT", "https://example.r2.cloudflarestorage.com"],
          ["CODING_CACHE_R2_BUCKET_NAME", "cache-bucket"],
          ["APP_ENV", "production"],
          ["APP_STAGE", "dev"],
          ["VERCEL_SANDBOX_PROJECT_ID", "project-1"],
          ["VERCEL_TEAM_ID", "team-1"],
        ]),
      );
      const response = yield* runRequest(
        new Request("http://localhost/coding-cache-proxy/cache-bucket/key", { method: "GET" }),
        provider,
      );

      expect(response.status).toBe(404);
    }),
  );

  it.effect("rejects requests without the sandbox proxy headers", () =>
    Effect.gen(function* () {
      const response = yield* runRequest(
        new Request("http://localhost/coding-cache-proxy/cache-bucket/key", { method: "GET" }),
        configured,
      );

      expect(response.status).toBe(403);
    }),
  );

  it.effect("enables authenticated proxy handling for local development", () =>
    Effect.gen(function* () {
      const provider = ConfigProvider.fromMap(
        new Map([
          ["APP_ENV", "development"],
          ["APP_STAGE", "dev"],
          ["CODING_CACHE_R2_ACCESS_KEY_ID", "access-key"],
          ["CODING_CACHE_R2_SECRET_ACCESS_KEY", "secret-key"],
          ["CODING_CACHE_R2_ENDPOINT", "https://example.r2.cloudflarestorage.com"],
          ["CODING_CACHE_R2_BUCKET_NAME", "cache-bucket"],
          ["VERCEL_SANDBOX_PROJECT_ID", "project-1"],
          ["VERCEL_TEAM_ID", "team-1"],
        ]),
      );
      const response = yield* runRequest(
        new Request("http://localhost/coding-cache-proxy/cache-bucket/key", { method: "GET" }),
        provider,
      );

      expect(response.status).toBe(403);
    }),
  );

  it.effect("rejects requests with a forged proxy token", () =>
    Effect.gen(function* () {
      const response = yield* runRequest(
        new Request("http://localhost/coding-cache-proxy/cache-bucket/key", {
          method: "GET",
          headers: {
            "vercel-forwarded-host": "example.r2.cloudflarestorage.com",
            "vercel-forwarded-scheme": "https",
            "vercel-forwarded-port": "443",
            "vercel-forwarded-path": "/cache-bucket/key",
            "vercel-sandbox-oidc-token": "not-a-real-token",
          },
        }),
        configured,
      );

      expect(response.status).toBe(403);
    }),
  );
});
