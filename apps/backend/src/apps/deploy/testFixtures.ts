import type { Duration } from "effect";
import { HttpClient, HttpClientResponse } from "@effect/platform";
import { GithubCoding } from "@reintersect/background-jobs";
import { PrismaService } from "@reintersect/database";
import { RedisClientService } from "@reintersect/effect/services";
import { Effect, Layer } from "effect";
import { GITHUB_OIDC_AUDIENCE, GITHUB_OIDC_ISSUER } from "./constants";
import { GithubOidcVerifier } from "./githubOidc";

interface StoredRedisValue {
  readonly value: string;
  readonly expire: Duration.Duration | undefined;
}

interface SignGithubOidcTokenOptions {
  readonly claims: Readonly<Record<string, unknown>>;
  readonly kid?: string;
  readonly alg?: string;
  readonly key?: CryptoKey;
}

interface SeedGithubTrustOptions {
  readonly appId: string;
  readonly repositoryId?: string;
  readonly ref?: string | null;
  readonly environment?: string | null;
  readonly defaultBranch?: string | null;
}

const RSASSA_PKCS1 = {
  name: "RSASSA-PKCS1-v1_5",
  modulusLength: 2048,
  publicExponent: new Uint8Array([1, 0, 1]),
  hash: "SHA-256",
} as const;

const generateRsaKey = () => crypto.subtle.generateKey(RSASSA_PKCS1, true, ["sign", "verify"]);

const segment = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");

const GITHUB_KID = "github-actions-test";

const REPOSITORY_ID = "424242";

export const COMMIT_SHA = "0123456789abcdef0123456789abcdef01234567";

const githubKeys = await generateRsaKey();

export const strangerKeys = await generateRsaKey();

export const githubJwk = {
  ...(await crypto.subtle.exportKey("jwk", githubKeys.publicKey)),
  kid: GITHUB_KID,
  alg: "RS256",
  use: "sig",
};

export const githubClaims = (
  overrides: Readonly<Record<string, unknown>> = {},
  nowSeconds = Math.floor(Date.now() / 1000),
) => ({
  iss: GITHUB_OIDC_ISSUER,
  aud: GITHUB_OIDC_AUDIENCE,
  sub: "repo:acme/deploys:ref:refs/heads/main",
  repository: "acme/deploys",
  repository_id: REPOSITORY_ID,
  repository_owner: "acme",
  ref: "refs/heads/main",
  ref_type: "branch",
  sha: COMMIT_SHA,
  event_name: "push",
  base_ref: "",
  head_ref: "",
  iat: nowSeconds,
  nbf: nowSeconds,
  exp: nowSeconds + 300,
  ...overrides,
});

export const pullRequestClaims = {
  sub: "repo:acme/deploys:pull_request",
  ref: "refs/pull/7/merge",
  event_name: "pull_request",
  base_ref: "main",
  head_ref: "feature/preview",
};

export const signGithubOidcToken = async ({
  claims,
  kid = GITHUB_KID,
  alg = "RS256",
  key = githubKeys.privateKey,
}: SignGithubOidcTokenOptions) => {
  const signingInput = `${segment({ typ: "JWT", alg, kid })}.${segment(claims)}`;
  const signature = await crypto.subtle.sign(
    RSASSA_PKCS1.name,
    key,
    new TextEncoder().encode(signingInput),
  );

  return `${signingInput}.${Buffer.from(signature).toString("base64url")}`;
};

export const jwksResponse = (keys: ReadonlyArray<object>, status = 200) =>
  new Response(JSON.stringify({ keys }), {
    status,
    headers: { "content-type": "application/json" },
  });

const githubJwksClient = (
  requests: Array<string>,
  respond: (attempt: number) => Response = () => jwksResponse([githubJwk]),
) =>
  Layer.succeed(
    HttpClient.HttpClient,
    HttpClient.make((request) =>
      Effect.sync(() => {
        requests.push(request.url);

        return HttpClientResponse.fromWeb(request, respond(requests.length));
      }),
    ),
  );

export const githubOidcTestLayer = (
  requests: Array<string> = [],
  respond?: (attempt: number) => Response,
) => GithubOidcVerifier.Default.pipe(Layer.provide(githubJwksClient(requests, respond)));

export const ACME_REPOSITORY = {
  repositoryId: REPOSITORY_ID,
  owner: "acme",
  name: "deploys",
  fullName: "acme/deploys",
  defaultBranch: "main",
  private: true,
};

export const githubRepositoriesTestLayer = (
  repositories: () => ReadonlyArray<typeof ACME_REPOSITORY> = () => [ACME_REPOSITORY],
  lookups: Array<string> = [],
) =>
  Layer.merge(
    Layer.succeed(GithubCoding, {
      listRepositoriesCached: (orgId: string) =>
        Effect.sync(() => {
          lookups.push(orgId);

          return repositories();
        }),
    } as never),
    Layer.succeed(
      HttpClient.HttpClient,
      HttpClient.make((request) =>
        Effect.succeed(HttpClientResponse.fromWeb(request, new Response(null, { status: 404 }))),
      ),
    ),
  );

export const memoryRedis = (store: Map<string, StoredRedisValue>) =>
  Layer.succeed(RedisClientService, {
    get: (key: string) => Effect.sync(() => store.get(key)?.value ?? null),
    set: (key: string, value: string, options?: { readonly expire?: Duration.Duration }) =>
      Effect.sync(() => {
        store.set(key, { value, expire: options?.expire });

        return true as const;
      }),
  } as never);

export const seedGithubTrust = Effect.fn("test.seedGithubTrust")(function* ({
  appId,
  repositoryId = REPOSITORY_ID,
  ref = null,
  environment = null,
  defaultBranch = "main",
}: SeedGithubTrustOptions) {
  const db = yield* PrismaService;

  return yield* db.appGithubTrust.create({
    data: { appId, repository: "acme/deploys", repositoryId, ref, environment, defaultBranch },
    select: { id: true },
  });
});
