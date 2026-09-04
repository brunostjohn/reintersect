import { createHash, createHmac } from "node:crypto";
import { HttpLayerRouter, HttpServerRequest, HttpServerResponse } from "@effect/platform";
import { PrismaService } from "@reintersect/database";
import { CODING_CACHE_PROXY_PATH, codingCacheProxyUrl } from "@reintersect/effect/utils";
import { SignatureV4 } from "@smithy/signature-v4";
import { defineSandboxProxy } from "@vercel/sandbox/proxy";
import { Config, Effect, Redacted, Runtime } from "effect";

const CODING_CACHE_NAMESPACE_VERSION = "v1";
const SIGNED_PASSTHROUGH_HEADERS = new Set([
  "content-type",
  "content-length",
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

const r2SecretAccessKey = (value: string) =>
  /^[0-9a-f]{64}$/i.test(value) ? value : createHash("sha256").update(value).digest("hex");

type HashSecret = string | ArrayBuffer | ArrayBufferView;

class ProxySha256 {
  private readonly hash: ReturnType<typeof createHash> | ReturnType<typeof createHmac>;

  constructor(secret?: HashSecret) {
    this.hash =
      secret === undefined
        ? createHash("sha256")
        : createHmac(
            "sha256",
            typeof secret === "string" ? secret : Buffer.from(secret as ArrayBufferLike),
          );
  }

  update(toHash: Uint8Array) {
    this.hash.update(toHash);
  }

  digest() {
    return Promise.resolve(new Uint8Array(this.hash.digest()));
  }
}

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
});

const workspacePrefix = (organizationId: string) =>
  `${CODING_CACHE_NAMESPACE_VERSION}/${digest(organizationId)}/`;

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

interface ForwardRequestOptions {
  readonly endpoint: URL;
  readonly request: Request;
  readonly signer: SignatureV4;
}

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

  return fetch(upstream, { method: request.method, headers: signed.headers, body });
};

const rerootedRequest = (request: Request) => {
  const publicBase = new URL(codingCacheProxyUrl);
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
      const enabled =
        configuration.appEnv === "production" &&
        (configuration.appStage === "dev" ||
          configuration.appStage === "staging" ||
          configuration.appStage === "production") &&
        ((configuration.accessKeyId !== "" &&
          secretAccessKey !== "" &&
          configuration.endpoint !== "" &&
          configuration.bucket !== "") ||
          (configuration.attachmentAccessKeyId !== "" &&
            attachmentSecretAccessKey !== "" &&
            configuration.attachmentEndpoint !== "" &&
            configuration.attachmentBucket !== ""));
      if (!enabled) return HttpServerResponse.empty({ status: 404 });

      const runtime = yield* Effect.runtime<PrismaService>();

      const runPromise = Runtime.runPromise(runtime);
      const cacheEndpoint =
        configuration.endpoint === "" ? undefined : new URL(configuration.endpoint);
      const attachmentEndpoint =
        configuration.attachmentEndpoint === ""
          ? undefined
          : new URL(configuration.attachmentEndpoint);
      const signer = (accessKeyId: string, secret: string) =>
        new SignatureV4({
          service: "s3",
          region: "auto",
          credentials: {
            accessKeyId,
            secretAccessKey: r2SecretAccessKey(secret),
          },
          sha256: ProxySha256,
          uriEscapePath: false,
        });
      const cacheSigner = signer(configuration.accessKeyId, secretAccessKey);
      const attachmentSigner = signer(
        configuration.attachmentAccessKeyId,
        attachmentSecretAccessKey,
      );
      const proxy = defineSandboxProxy(async (proxied, meta) => {
        const scope = await runPromise(sandboxStorageScope(meta.sandboxName));
        if (scope === undefined) return new Response("Forbidden", { status: 403 });

        const url = new URL(proxied.url);
        if (
          cacheEndpoint !== undefined &&
          authorizedCacheRequest({
            bucket: configuration.bucket,
            method: proxied.method,
            organizationId: scope.organizationId,
            url,
          })
        ) {
          return forwardSignedRequest({
            endpoint: cacheEndpoint,
            request: proxied,
            signer: cacheSigner,
          });
        }
        if (
          attachmentEndpoint !== undefined &&
          authorizedAttachmentRequest({
            bucket: configuration.attachmentBucket,
            conversationId: scope.conversationId,
            method: proxied.method,
            organizationId: scope.organizationId,
            url,
          })
        ) {
          return forwardSignedRequest({
            endpoint: attachmentEndpoint,
            request: proxied,
            signer: attachmentSigner,
          });
        }
        return new Response("Forbidden", { status: 403 });
      });

      const webRequest = yield* HttpServerRequest.toWeb(request);

      const response = yield* Effect.promise(() => proxy(rerootedRequest(webRequest)));

      return HttpServerResponse.fromWeb(response);
    },
    Effect.onError((e) =>
      Effect.logError("Failed to handle coding-cache-proxy.route", { cause: e }),
    ),
  ),
);
