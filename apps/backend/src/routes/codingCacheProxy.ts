import { createHash } from "node:crypto";
import { Sha256 } from "@aws-crypto/sha256-js";
import { HttpLayerRouter, HttpServerRequest, HttpServerResponse } from "@effect/platform";
import { PrismaService } from "@reintersect/database";
import { CODING_CACHE_PROXY_PATH, codingCacheProxyUrl } from "@reintersect/effect/utils";
import { SignatureV4 } from "@smithy/signature-v4";
import { defineSandboxProxy } from "@vercel/sandbox/proxy";
import { Config, Effect, Redacted, Runtime } from "effect";

const CODING_CACHE_NAMESPACE_VERSION = "v1";
const SIGNED_PASSTHROUGH_HEADERS = new Set([
  "content-type",
  "content-md5",
  "range",
  "if-match",
  "if-none-match",
  "if-modified-since",
  "if-unmodified-since",
]);
const SIGNED_AMZ_HEADERS = new Set([
  "x-amz-content-sha256",
  "x-amz-decoded-content-length",
  "x-amz-trailer",
  "x-amz-checksum-algorithm",
  "x-amz-checksum-crc32",
  "x-amz-checksum-crc32c",
  "x-amz-checksum-sha1",
  "x-amz-checksum-sha256",
  "x-amz-sdk-checksum-algorithm",
]);
const LIST_QUERY_KEYS = new Set([
  "list-type",
  "prefix",
  "delimiter",
  "max-keys",
  "continuation-token",
  "start-after",
  "encoding-type",
  "fetch-owner",
]);
const OBJECT_QUERY_KEYS = new Set(["uploads", "uploadId", "partNumber", "x-id"]);
const OBJECT_METHODS = new Set(["GET", "HEAD", "PUT", "DELETE"]);

const digest = (value: unknown) =>
  createHash("sha256").update(JSON.stringify(value)).digest("hex").slice(0, 32);

const proxyConfiguration = Config.all({
  accessKeyId: Config.string("CODING_CACHE_R2_ACCESS_KEY_ID").pipe(Config.withDefault("")),
  secretAccessKey: Config.redacted("CODING_CACHE_R2_SECRET_ACCESS_KEY").pipe(
    Config.withDefault(Redacted.make("")),
  ),
  endpoint: Config.string("CODING_CACHE_R2_ENDPOINT").pipe(Config.withDefault("")),
  bucket: Config.string("CODING_CACHE_R2_BUCKET_NAME").pipe(Config.withDefault("")),
  appEnv: Config.string("APP_ENV").pipe(Config.withDefault("development")),
  appStage: Config.string("APP_STAGE").pipe(Config.withDefault("unknown")),
  attachmentAccessKeyId: Config.string("AGENT_ATTACHMENTS_R2_READ_ACCESS_KEY_ID").pipe(
    Config.withDefault(""),
  ),
  attachmentSecretAccessKey: Config.redacted("AGENT_ATTACHMENTS_R2_READ_SECRET_ACCESS_KEY").pipe(
    Config.withDefault(Redacted.make("")),
  ),
  attachmentEndpoint: Config.string("AGENT_ATTACHMENTS_R2_ENDPOINT").pipe(Config.withDefault("")),
  attachmentBucket: Config.string("AGENT_ATTACHMENTS_R2_BUCKET_NAME").pipe(Config.withDefault("")),
  vercelProjectId: Config.string("VERCEL_SANDBOX_PROJECT_ID").pipe(Config.withDefault("")),
  vercelTeamId: Config.string("VERCEL_TEAM_ID").pipe(Config.withDefault("")),
});

const workspacePrefix = (organizationId: string) =>
  `${CODING_CACHE_NAMESPACE_VERSION}/${digest(organizationId)}/`;

interface SandboxProxyIdentityOptions {
  readonly actualProjectId: string;
  readonly actualTeamId: string;
  readonly expectedProjectId: string;
  readonly expectedTeamId: string;
}

export const trustedSandboxProxyIdentity = ({
  actualProjectId,
  actualTeamId,
  expectedProjectId,
  expectedTeamId,
}: SandboxProxyIdentityOptions) =>
  actualProjectId === expectedProjectId && actualTeamId === expectedTeamId;

export const requestTargetsStorageEndpoint = (requestUrl: URL, endpoint: URL) =>
  requestUrl.origin === endpoint.origin;

const sandboxStorageScope = Effect.fn("codingCacheProxy.sandboxStorageScope")(function* (
  sandboxName: string,
) {
  const db = yield* PrismaService;

  const sandbox = yield* db.memberAgentConversationCodingSandbox.findUnique({
    where: { vercelSandboxName: sandboxName },
    select: { conversationId: true, conversation: { select: { organizationId: true } } },
  });

  return sandbox === null
    ? undefined
    : {
        conversationId: sandbox.conversationId,
        organizationId: sandbox.conversation.organizationId,
      };
});

interface BucketRootRequestOptions {
  readonly method: string;
  readonly prefix: string;
  readonly url: URL;
}

const authorizedBucketRootRequest = ({ method, prefix, url }: BucketRootRequestOptions) => {
  if (method === "HEAD") return url.search === "";
  if (method !== "GET") return false;

  const queryKeys = [...url.searchParams.keys()];
  if (queryKeys.length === 1 && queryKeys[0] === "location") return true;

  return (
    queryKeys.every((key) => LIST_QUERY_KEYS.has(key)) &&
    url.searchParams.get("list-type") === "2" &&
    url.searchParams.get("prefix")?.startsWith(prefix) === true
  );
};

interface AuthorizeRequestOptions {
  readonly bucket: string;
  readonly method: string;
  readonly organizationId: string;
  readonly url: URL;
}

export const authorizedCacheRequest = ({
  bucket,
  method,
  organizationId,
  url,
}: AuthorizeRequestOptions) => {
  const prefix = workspacePrefix(organizationId);
  const bucketPath = `/${bucket}`;

  if (url.pathname === bucketPath || url.pathname === `${bucketPath}/`)
    return authorizedBucketRootRequest({ method, prefix, url });

  const objectPath = `${bucketPath}/${prefix}`;
  if (!url.pathname.startsWith(objectPath) || url.pathname === objectPath) return false;
  if (![...url.searchParams.keys()].every((key) => OBJECT_QUERY_KEYS.has(key))) return false;
  if (OBJECT_METHODS.has(method)) return true;

  return method === "POST" && (url.searchParams.has("uploads") || url.searchParams.has("uploadId"));
};

interface AuthorizeAttachmentRequestOptions {
  readonly bucket: string;
  readonly conversationId: string;
  readonly method: string;
  readonly organizationId: string;
  readonly url: URL;
}

export const authorizedAttachmentRequest = ({
  bucket,
  conversationId,
  method,
  organizationId,
  url,
}: AuthorizeAttachmentRequestOptions) => {
  const prefix = `${organizationId}/${conversationId}/`;
  const bucketPath = `/${bucket}`;

  if (url.pathname === bucketPath || url.pathname === `${bucketPath}/`)
    return authorizedBucketRootRequest({ method, prefix, url });

  const objectPath = `${bucketPath}/${prefix}`;

  return (
    (method === "GET" || method === "HEAD") &&
    url.search === "" &&
    url.pathname.startsWith(objectPath) &&
    url.pathname !== objectPath
  );
};

export const proxyRequestHeaders = (request: Request, host: string): Record<string, string> => {
  const forwarded = [...request.headers]
    .map(([key, value]) => [key.toLowerCase(), value] as const)
    .filter(([key]) => SIGNED_PASSTHROUGH_HEADERS.has(key) || SIGNED_AMZ_HEADERS.has(key));

  return {
    host,
    "x-amz-content-sha256": "UNSIGNED-PAYLOAD",
    ...Object.fromEntries(forwarded),
  };
};

export const proxyResponseHeaders = (response: Response) => {
  const headers = new Headers(response.headers);
  if (headers.has("content-encoding")) {
    headers.delete("content-encoding");
    headers.delete("content-length");
  }
  headers.delete("transfer-encoding");
  return headers;
};

interface ForwardRequestOptions {
  readonly endpoint: URL;
  readonly request: Request;
  readonly signer: SignatureV4;
}

interface ProxyStorageOptions {
  readonly accessKeyId: string;
  readonly bucket: string;
  readonly endpoint: string;
  readonly secretAccessKey: string;
}

const proxyStorage = ({ accessKeyId, bucket, endpoint, secretAccessKey }: ProxyStorageOptions) => {
  if (accessKeyId === "" || bucket === "" || endpoint === "" || secretAccessKey === "") return;

  return {
    bucket,
    endpoint: new URL(endpoint),
    signer: new SignatureV4({
      service: "s3",
      region: "auto",
      credentials: { accessKeyId, secretAccessKey },
      sha256: Sha256,
      uriEscapePath: false,
    }),
  };
};

const forwardSignedRequest = async ({ endpoint, request, signer }: ForwardRequestOptions) => {
  const incoming = new URL(request.url);
  const upstream = new URL(`${incoming.pathname}${incoming.search}`, endpoint);
  const body =
    request.method === "GET" || request.method === "HEAD"
      ? undefined
      : new Uint8Array(await request.arrayBuffer());
  const signed = await signer.sign({
    method: request.method,
    protocol: upstream.protocol,
    hostname: upstream.hostname,
    path: upstream.pathname,
    query: Object.fromEntries(upstream.searchParams),
    headers: proxyRequestHeaders(request, upstream.host),
    body,
  });

  const headers = new Headers(signed.headers);
  headers.set("accept-encoding", "identity");
  const response = await fetch(upstream, { method: request.method, headers, body });

  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers: proxyResponseHeaders(response),
  });
};

export const proxyAudienceUrl = (request: Request, appEnv: string) => {
  if (appEnv !== "development") return new URL(codingCacheProxyUrl);

  const host = request.headers.get("x-forwarded-host");
  const protocol = request.headers.get("x-forwarded-proto");
  if (host === null || protocol !== "https") return new URL(codingCacheProxyUrl);

  return new URL(`${protocol}://${host}${CODING_CACHE_PROXY_PATH}`);
};

const rerootedRequest = (request: Request, appEnv: string) => {
  const publicBase = proxyAudienceUrl(request, appEnv);
  const incoming = new URL(request.url);
  const target = new URL(`${incoming.pathname}${incoming.search}`, publicBase.origin);

  return new Request(target, request);
};

export const CodingCacheProxy = HttpLayerRouter.route(
  "*",
  `${CODING_CACHE_PROXY_PATH}/*`,
  Effect.fn("coding-cache-proxy.route")(
    function* (request) {
      const configuration = yield* proxyConfiguration;
      const secretAccessKey = Redacted.value(configuration.secretAccessKey);
      const attachmentSecretAccessKey = Redacted.value(configuration.attachmentSecretAccessKey);
      const enabledEnvironment =
        (configuration.appEnv === "production" &&
          (configuration.appStage === "dev" ||
            configuration.appStage === "staging" ||
            configuration.appStage === "production")) ||
        (configuration.appEnv === "development" &&
          (configuration.appStage === "dev" || configuration.appStage === "local-dev"));
      const cache = proxyStorage({
        accessKeyId: configuration.accessKeyId,
        bucket: configuration.bucket,
        endpoint: configuration.endpoint,
        secretAccessKey,
      });
      const attachments = proxyStorage({
        accessKeyId: configuration.attachmentAccessKeyId,
        bucket: configuration.attachmentBucket,
        endpoint: configuration.attachmentEndpoint,
        secretAccessKey: attachmentSecretAccessKey,
      });
      const identityConfigured =
        configuration.vercelProjectId !== "" && configuration.vercelTeamId !== "";
      if (
        !(enabledEnvironment && identityConfigured) ||
        (cache === undefined && attachments === undefined)
      )
        return HttpServerResponse.empty({ status: 404 });

      const runtime = yield* Effect.runtime<PrismaService>();

      const runPromise = Runtime.runPromise(runtime);
      const proxy = defineSandboxProxy(async (proxied, meta) => {
        if (
          !trustedSandboxProxyIdentity({
            actualProjectId: meta.projectId,
            actualTeamId: meta.teamId,
            expectedProjectId: configuration.vercelProjectId,
            expectedTeamId: configuration.vercelTeamId,
          })
        )
          return new Response("Forbidden", { status: 403 });

        const scope = await runPromise(sandboxStorageScope(meta.sandboxName));
        if (scope === undefined) return new Response("Forbidden", { status: 403 });

        const url = new URL(proxied.url);
        if (
          cache !== undefined &&
          requestTargetsStorageEndpoint(url, cache.endpoint) &&
          authorizedCacheRequest({
            bucket: cache.bucket,
            method: proxied.method,
            organizationId: scope.organizationId,
            url,
          })
        ) {
          return forwardSignedRequest({
            endpoint: cache.endpoint,
            request: proxied,
            signer: cache.signer,
          });
        }
        if (
          attachments !== undefined &&
          requestTargetsStorageEndpoint(url, attachments.endpoint) &&
          authorizedAttachmentRequest({
            bucket: attachments.bucket,
            conversationId: scope.conversationId,
            method: proxied.method,
            organizationId: scope.organizationId,
            url,
          })
        ) {
          return forwardSignedRequest({
            endpoint: attachments.endpoint,
            request: proxied,
            signer: attachments.signer,
          });
        }
        return new Response("Forbidden", { status: 403 });
      });

      const webRequest = yield* HttpServerRequest.toWeb(request);

      const response = yield* Effect.promise(() =>
        proxy(rerootedRequest(webRequest, configuration.appEnv)),
      );

      return HttpServerResponse.fromWeb(response);
    },
    Effect.onError((e) =>
      Effect.logError("Failed to handle coding-cache-proxy.route", { cause: e }),
    ),
  ),
);
