import { createVerify, generateKeyPairSync } from "node:crypto";
import { FetchHttpClient } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { ConfigProvider, Effect } from "effect";
import { afterEach, vi } from "vitest";
import {
  getAppInstallation,
  githubAppJwt,
  mintInstallationToken,
} from "#services/workspaceIntegrations/adapters/github/app";

const { publicKey, privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });

const privatePem = privateKey.export({ type: "pkcs1", format: "pem" }).toString();

const CONFIG = ConfigProvider.fromMap(
  new Map([
    ["GITHUB_APP_ID", "424242"],
    ["GITHUB_APP_PRIVATE_KEY", Buffer.from(privatePem, "utf8").toString("base64")],
  ]),
);

const withEnv = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
  effect.pipe(Effect.provide(FetchHttpClient.layer), Effect.withConfigProvider(CONFIG));

const jsonOnce = (body: unknown, status = 200) =>
  vi.spyOn(globalThis, "fetch").mockResolvedValue(
    new Response(JSON.stringify(body), {
      status,
      headers: { "content-type": "application/json" },
    }),
  );

const decodePart = (part: string) =>
  JSON.parse(Buffer.from(part.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8"));

describe("githubAppJwt", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it.effect("signs a verifiable RS256 app JWT with backdated claims", () =>
    withEnv(
      Effect.gen(function* () {
        const jwt = yield* githubAppJwt;

        const [header, payload, signature] = jwt.split(".");
        expect(header).toBeDefined();
        expect(payload).toBeDefined();
        expect(signature).toBeDefined();

        expect(decodePart(String(header))).toStrictEqual({ alg: "RS256", typ: "JWT" });

        const claims = decodePart(String(payload));
        expect(claims.iss).toBe("424242");
        expect(claims.exp - claims.iat).toBe(600);

        const verifier = createVerify("RSA-SHA256");
        verifier.update(`${header}.${payload}`);
        const normalised = String(signature).replace(/-/g, "+").replace(/_/g, "/");
        expect(verifier.verify(publicKey, normalised, "base64")).toBe(true);
      }),
    ),
  );

  it.effect("accepts a raw PEM key that was not base64-wrapped", () =>
    Effect.gen(function* () {
      const jwt = yield* githubAppJwt;

      expect(jwt.split(".")).toHaveLength(3);
    }).pipe(
      Effect.provide(FetchHttpClient.layer),
      Effect.withConfigProvider(
        ConfigProvider.fromMap(
          new Map([
            ["GITHUB_APP_ID", "424242"],
            ["GITHUB_APP_PRIVATE_KEY", privatePem],
          ]),
        ),
      ),
    ),
  );

  it.effect("fails as misconfigured when the private key cannot sign", () =>
    Effect.gen(function* () {
      const error = yield* githubAppJwt.pipe(Effect.flip);

      expect(error.cause._tag).toBe("IntegrationAdapterMisconfiguredCause");
    }).pipe(
      Effect.provide(FetchHttpClient.layer),
      Effect.withConfigProvider(
        ConfigProvider.fromMap(
          new Map([
            ["GITHUB_APP_ID", "424242"],
            ["GITHUB_APP_PRIVATE_KEY", Buffer.from("not-a-key").toString("base64")],
          ]),
        ),
      ),
    ),
  );
});

describe("installation API", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it.effect("mints an installation token and maps its expiry to a Date", () =>
    withEnv(
      Effect.gen(function* () {
        const fetchSpy = jsonOnce({ token: "ghs_minted", expires_at: "2026-08-24T13:00:00Z" });

        const minted = yield* mintInstallationToken("991122");

        expect(minted.accessToken).toBe("ghs_minted");
        expect(minted.expiresAt).toStrictEqual(new Date("2026-08-24T13:00:00Z"));

        const [input, init] = fetchSpy.mock.calls[0] ?? [];
        const url = input instanceof Request ? input.url : String(input);
        const method = input instanceof Request ? input.method : init?.method;
        expect(url).toBe("https://api.github.com/app/installations/991122/access_tokens");
        expect(method).toBe("POST");
        expect((input instanceof Request ? input.body : init?.body) ?? null).toBeNull();
      }),
    ),
  );

  it.effect("narrows a minted token to the requested permissions", () =>
    withEnv(
      Effect.gen(function* () {
        const fetchSpy = jsonOnce({ token: "ghs_scoped", expires_at: "2026-09-12T13:00:00Z" });

        yield* mintInstallationToken("991122", {
          permissions: { contents: "read", actions: "write" },
        });

        const [input, init] = fetchSpy.mock.calls[0] ?? [];
        const method = input instanceof Request ? input.method : init?.method;
        expect(method).toBe("POST");

        const body = yield* Effect.promise(() =>
          input instanceof Request ? input.clone().text() : new Response(init?.body).text(),
        );
        expect(JSON.parse(body)).toStrictEqual({
          permissions: { contents: "read", actions: "write" },
        });
      }),
    ),
  );

  it.effect("scopes a minted token to the requested repositories", () =>
    withEnv(
      Effect.gen(function* () {
        const fetchSpy = jsonOnce({ token: "ghs_scoped", expires_at: "2026-09-12T13:00:00Z" });

        yield* mintInstallationToken("991122", {
          permissions: { contents: "read" },
          repositoryIds: [123, 456],
        });

        const [input, init] = fetchSpy.mock.calls[0] ?? [];
        const body = yield* Effect.promise(() =>
          input instanceof Request ? input.clone().text() : new Response(init?.body).text(),
        );
        expect(JSON.parse(body)).toStrictEqual({
          permissions: { contents: "read" },
          repository_ids: [123, 456],
        });
      }),
    ),
  );

  it.effect("sends no repository scope when the repository list is empty", () =>
    withEnv(
      Effect.gen(function* () {
        const fetchSpy = jsonOnce({ token: "ghs_scoped", expires_at: "2026-09-12T13:00:00Z" });

        yield* mintInstallationToken("991122", {
          permissions: { contents: "read" },
          repositoryIds: [],
        });

        const [input, init] = fetchSpy.mock.calls[0] ?? [];
        const body = yield* Effect.promise(() =>
          input instanceof Request ? input.clone().text() : new Response(init?.body).text(),
        );
        expect(JSON.parse(body)).toStrictEqual({ permissions: { contents: "read" } });
      }),
    ),
  );

  it.effect("reports a refused mint as a request failure that carries its status", () =>
    withEnv(
      Effect.gen(function* () {
        jsonOnce({ message: "Bad credentials" }, 401);

        const error = yield* mintInstallationToken("991122").pipe(Effect.flip);

        expect(error.cause._tag).toBe("IntegrationFailedToExecuteRequestCause");
        expect(error.cause).toMatchObject({ status: 401 });
      }),
    ),
  );

  it.effect("reads an installation's account through the app JWT", () =>
    withEnv(
      Effect.gen(function* () {
        jsonOnce({
          id: 991_122,
          account: { id: 55, login: "reintersect", type: "Organization" },
          repository_selection: "all",
          suspended_at: null,
        });

        const installation = yield* getAppInstallation("991122");

        expect(installation.account?.login).toBe("reintersect");
        expect(installation.repository_selection).toBe("all");
      }),
    ),
  );
});
