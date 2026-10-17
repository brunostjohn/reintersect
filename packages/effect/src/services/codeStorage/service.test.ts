import { generateKeyPairSync, verify } from "node:crypto";
import { HttpClient, HttpClientError, UrlParams } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import {
  Chunk,
  ConfigProvider,
  Effect,
  Exit,
  Fiber,
  Layer,
  Option,
  Redacted,
  Stream,
  TestClock,
  Tracer,
} from "effect";
import {
  jsonResponse,
  type RecordedHttpRequest,
  recordingHttpClient,
} from "#testFixtures/httpClient";
import { CodeStorageError } from "./errors";
import { codeStorageConfigurationError } from "./key";
import { CodeStorage } from "./service";

const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });

const CONFIG = new Map([
  [
    "CODE_STORAGE_API_KEY_BASE64",
    Buffer.from(privateKey.export({ type: "pkcs8", format: "pem" }).toString()).toString("base64"),
  ],
]);

const NOW = Date.parse("2026-10-17T09:30:00.000Z");
const NOW_SECONDS = NOW / 1000;

const REPOSITORY = "production/org_1/repo_1";
const ENCODED_REPOSITORY = "production%2Forg_1%2Frepo_1";
const API = "https://api.reintersect.code.storage/api";

const WIRE_REPOSITORY = {
  repo_id: "repo_7f2b3d9",
  repo_name: REPOSITORY,
  url: REPOSITORY,
  default_branch: "main",
  created_at: "2026-10-17T09:00:00Z",
};

const WIRE_BRANCH = {
  name: "main",
  head_sha: "a1b2c3d4e5f6",
  created_at: "2026-10-17T09:10:00Z",
  cursor: "b_1",
};

const problemResponse = (status: number, code: string, headers: Record<string, string> = {}) =>
  new Response(
    JSON.stringify({ type: "about:blank", title: code, status, code, detail: "upstream detail" }),
    {
      status,
      headers: { "content-type": "application/problem+json", ...headers },
    },
  );

const withCodeStorage = <A, E>(
  effect: Effect.Effect<A, E, CodeStorage>,
  client: Layer.Layer<HttpClient.HttpClient>,
) =>
  effect.pipe(
    Effect.provide(CodeStorage.DefaultWithoutDependencies.pipe(Layer.provide(client))),
    Effect.withConfigProvider(ConfigProvider.fromMap(CONFIG)),
  );

const segmentsOf = (token: string) => {
  const [header = "", payload = "", signature = ""] = token.split(".");

  return { header, payload, signature };
};

const claimsOf = (token: string) =>
  JSON.parse(Buffer.from(segmentsOf(token).payload, "base64url").toString("utf8")) as Record<
    string,
    unknown
  >;

const bearerClaims = (request: RecordedHttpRequest | undefined) =>
  claimsOf((request?.authorization ?? "").replace(/^Bearer /, ""));

const query = (request: RecordedHttpRequest | undefined) =>
  UrlParams.toString(request?.urlParams ?? UrlParams.empty);

const withRecordedSpans = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
  Effect.gen(function* () {
    const native = yield* Effect.tracer;

    const spans: Array<Tracer.Span> = [];
    const recording = Tracer.make({
      span: (...args) => {
        const span = native.span(...args);
        spans.push(span);
        return span;
      },
      context: (f, fiber) => native.context(f, fiber),
    });
    const result = yield* Effect.withTracer(effect, recording);

    return { result, spans };
  });

describe("CodeStorage", () => {
  it.effect("fails layer construction without the key", () =>
    Effect.gen(function* () {
      const exit = yield* CodeStorage.pipe(
        Effect.provide(
          CodeStorage.DefaultWithoutDependencies.pipe(
            Layer.provide(recordingHttpClient({ sent: [], reply: () => jsonResponse({}) })),
          ),
        ),
        Effect.withConfigProvider(ConfigProvider.fromMap(new Map())),
        Effect.exit,
      );

      expect(exit).toStrictEqual(Exit.fail(codeStorageConfigurationError("missing")));
    }),
  );

  it.effect("creates a repository with a repo-scoped repo:write token", () => {
    const sent: Array<RecordedHttpRequest> = [];

    return Effect.gen(function* () {
      yield* TestClock.setTime(NOW);

      const result = yield* withCodeStorage(
        Effect.flatMap(CodeStorage, (storage) =>
          storage.createRepository({ name: REPOSITORY, defaultBranch: "main" }),
        ),
        recordingHttpClient({
          sent,
          reply: () =>
            jsonResponse(
              {
                repo_id: "repo_7f2b3d9",
                repo_name: REPOSITORY,
                http_url: REPOSITORY,
                message: "created",
              },
              201,
            ),
        }),
      );

      expect(result).toStrictEqual({ name: REPOSITORY, created: true });
      expect(sent).toHaveLength(1);
      expect(sent[0]?.method).toBe("POST");
      expect(sent[0]?.url).toBe(`${API}/repos`);
      expect(sent[0]?.body).toStrictEqual({ repo_name: REPOSITORY, default_branch: "main" });
      expect(bearerClaims(sent[0])).toStrictEqual({
        iss: "reintersect",
        sub: "reintersect.createRepository",
        repo: REPOSITORY,
        scopes: ["repo:write"],
        iat: NOW_SECONDS,
        exp: NOW_SECONDS + 300,
      });
    });
  });

  it.effect("signs request tokens the registered public key verifies", () => {
    const sent: Array<RecordedHttpRequest> = [];

    return Effect.gen(function* () {
      yield* withCodeStorage(
        Effect.flatMap(CodeStorage, (storage) => storage.deleteRepository(REPOSITORY)),
        recordingHttpClient({
          sent,
          reply: () =>
            jsonResponse({ repo_id: "repo_7f2b3d9", repo_name: REPOSITORY, message: "deleted" }),
        }),
      );

      const { header, payload, signature } = segmentsOf(
        (sent[0]?.authorization ?? "").replace(/^Bearer /, ""),
      );

      expect(
        verify(
          "sha256",
          Buffer.from(`${header}.${payload}`),
          { key: publicKey, dsaEncoding: "ieee-p1363" },
          Buffer.from(signature, "base64url"),
        ),
      ).toBe(true);
    });
  });

  it.effect("reports an existing repository as not created", () =>
    Effect.gen(function* () {
      const result = yield* withCodeStorage(
        Effect.flatMap(CodeStorage, (storage) => storage.createRepository({ name: REPOSITORY })),
        recordingHttpClient({
          sent: [],
          reply: () =>
            jsonResponse({
              repo_id: "repo_7f2b3d9",
              repo_name: REPOSITORY,
              http_url: REPOSITORY,
              message: "exists",
            }),
        }),
      );

      expect(result).toStrictEqual({ name: REPOSITORY, created: false });
    }),
  );

  it.effect("fails a create that conflicts with an existing upstream as already existing", () => {
    const sent: Array<RecordedHttpRequest> = [];

    return Effect.gen(function* () {
      const error = yield* withCodeStorage(
        Effect.flatMap(CodeStorage, (storage) => storage.createRepository({ name: REPOSITORY })),
        recordingHttpClient({ sent, reply: () => problemResponse(409, "conflict") }),
      ).pipe(Effect.flip);

      expect(error).toMatchObject({
        _tag: "CodeStorageAlreadyExistsError",
        operation: "createRepository",
        repository: REPOSITORY,
        code: "conflict",
      });
      expect(error.message).not.toContain("upstream detail");
      expect(sent).toHaveLength(1);
    });
  });

  it.effect("runs a create once when code.storage is unavailable", () => {
    const sent: Array<RecordedHttpRequest> = [];

    return Effect.gen(function* () {
      const error = yield* withCodeStorage(
        Effect.flatMap(CodeStorage, (storage) => storage.createRepository({ name: REPOSITORY })),
        recordingHttpClient({ sent, reply: () => problemResponse(503, "service_unavailable") }),
      ).pipe(Effect.flip);

      expect(error).toMatchObject({ _tag: "CodeStorageUnavailableError", reason: "upstream" });
      expect(sent).toHaveLength(1);
    });
  });

  it.effect("passes the rate limit delay on a create without retrying", () => {
    const sent: Array<RecordedHttpRequest> = [];

    return Effect.gen(function* () {
      const error = yield* withCodeStorage(
        Effect.flatMap(CodeStorage, (storage) => storage.createRepository({ name: REPOSITORY })),
        recordingHttpClient({
          sent,
          reply: () => problemResponse(429, "rate_limited", { "retry-after": "3" }),
        }),
      ).pipe(Effect.flip);

      expect(error).toMatchObject({ _tag: "CodeStorageRateLimitedError", retryAfterSeconds: 3 });
      expect(sent).toHaveLength(1);
    });
  });

  it.effect("reads a repository and whether it has any branch", () => {
    const sent: Array<RecordedHttpRequest> = [];

    return Effect.gen(function* () {
      const repository = yield* withCodeStorage(
        Effect.flatMap(CodeStorage, (storage) => storage.getRepository(REPOSITORY)),
        recordingHttpClient({
          sent,
          reply: (_request, attempt) =>
            attempt === 0
              ? jsonResponse(WIRE_REPOSITORY)
              : jsonResponse({ branches: [], has_more: false }),
        }),
      );

      expect(repository).toStrictEqual(
        Option.some({
          name: REPOSITORY,
          defaultBranch: "main",
          createdAt: new Date("2026-10-17T09:00:00Z"),
          upstream: Option.none(),
          empty: true,
        }),
      );
      expect(sent.map(({ method, url }) => `${method} ${url}`)).toStrictEqual([
        `GET ${API}/repos/${ENCODED_REPOSITORY}`,
        `GET ${API}/repos/${ENCODED_REPOSITORY}/branches`,
      ]);
      expect(query(sent[1])).toBe("limit=1");
      expect(bearerClaims(sent[0])).toMatchObject({ repo: REPOSITORY, scopes: ["git:read"] });
      expect(bearerClaims(sent[1])).toMatchObject({ repo: REPOSITORY, scopes: ["git:read"] });
    });
  });

  it.effect("reports a repository with a branch as not empty", () =>
    Effect.gen(function* () {
      const repository = yield* withCodeStorage(
        Effect.flatMap(CodeStorage, (storage) => storage.getRepository(REPOSITORY)),
        recordingHttpClient({
          sent: [],
          reply: (_request, attempt) =>
            attempt === 0
              ? jsonResponse({
                  ...WIRE_REPOSITORY,
                  upstream: { provider: "github", owner: "acme", name: "app" },
                })
              : jsonResponse({ branches: [WIRE_BRANCH], has_more: false }),
        }),
      );

      expect(Option.map(repository, ({ empty, upstream }) => ({ empty, upstream }))).toStrictEqual(
        Option.some({
          empty: false,
          upstream: Option.some({ provider: "github", owner: "acme", name: "app" }),
        }),
      );
    }),
  );

  it.effect("answers none for a missing repository without reading branches", () => {
    const sent: Array<RecordedHttpRequest> = [];

    return Effect.gen(function* () {
      const repository = yield* withCodeStorage(
        Effect.flatMap(CodeStorage, (storage) => storage.getRepository(REPOSITORY)),
        recordingHttpClient({ sent, reply: () => problemResponse(404, "repository_not_found") }),
      );

      expect(repository).toStrictEqual(Option.none());
      expect(sent).toHaveLength(1);
    });
  });

  it.effect.each([
    [
      "an accepted delete",
      () => jsonResponse({ repo_id: "r", repo_name: REPOSITORY, message: "ok" }),
      true,
    ],
    ["a missing repository", () => problemResponse(404, "repository_not_found"), false],
    ["an already deleted repository", () => problemResponse(409, "repository_deleted"), false],
  ] as const)("deletes once and reports %s", ([, reply, deleted]) => {
    const sent: Array<RecordedHttpRequest> = [];

    return Effect.gen(function* () {
      const result = yield* withCodeStorage(
        Effect.flatMap(CodeStorage, (storage) => storage.deleteRepository(REPOSITORY)),
        recordingHttpClient({ sent, reply }),
      );

      expect(result).toStrictEqual({ deleted });
      expect(sent).toHaveLength(1);
      expect(sent[0]?.method).toBe("DELETE");
      expect(sent[0]?.url).toBe(`${API}/repos/${ENCODED_REPOSITORY}`);
      expect(bearerClaims(sent[0])).toMatchObject({ repo: REPOSITORY, scopes: ["repo:write"] });
    });
  });

  it.effect("lists repositories with an organization token and a next cursor", () => {
    const sent: Array<RecordedHttpRequest> = [];

    return Effect.gen(function* () {
      const page = yield* withCodeStorage(
        Effect.flatMap(CodeStorage, (storage) =>
          storage.listRepositories({ query: "production/org_1/", limit: 50 }),
        ),
        recordingHttpClient({
          sent,
          reply: () =>
            jsonResponse({ repos: [WIRE_REPOSITORY], has_more: true, next_cursor: "next" }),
        }),
      );

      expect(page.repositories.map(({ name }) => name)).toStrictEqual([REPOSITORY]);
      expect(page.nextCursor).toStrictEqual(Option.some("next"));
      expect(sent[0]?.url).toBe(`${API}/repos`);
      expect(query(sent[0])).toBe("q=production%2Forg_1%2F&limit=50");

      const claims = bearerClaims(sent[0]);

      expect(claims).toMatchObject({ scopes: ["org:read"] });
      expect(claims).not.toHaveProperty("repo");
    });
  });

  it.effect("lists branches and drops the cursor on the last page", () => {
    const sent: Array<RecordedHttpRequest> = [];

    return Effect.gen(function* () {
      const page = yield* withCodeStorage(
        Effect.flatMap(CodeStorage, (storage) =>
          storage.listBranches({ repository: REPOSITORY, cursor: "b_0", ephemeral: true }),
        ),
        recordingHttpClient({
          sent,
          reply: () =>
            jsonResponse({ branches: [WIRE_BRANCH], has_more: false, next_cursor: "stale" }),
        }),
      );

      expect(page).toStrictEqual({
        branches: [
          { name: "main", headSha: "a1b2c3d4e5f6", createdAt: new Date("2026-10-17T09:10:00Z") },
        ],
        nextCursor: Option.none(),
      });
      expect(query(sent[0])).toBe("cursor=b_0&ephemeral=true");
    });
  });

  it.effect("retries a branch read after a transient failure", () => {
    const sent: Array<RecordedHttpRequest> = [];

    return Effect.gen(function* () {
      const fiber = yield* withCodeStorage(
        Effect.flatMap(CodeStorage, (storage) =>
          Effect.fork(storage.listBranches({ repository: REPOSITORY })),
        ),
        recordingHttpClient({
          sent,
          reply: (_request, attempt) =>
            attempt === 0
              ? problemResponse(409, "repository_thawing", { "retry-after": "1" })
              : jsonResponse({ branches: [], has_more: false }),
        }),
      );
      yield* TestClock.adjust("10 seconds");
      const page = yield* Fiber.join(fiber);

      expect(page.branches).toStrictEqual([]);
      expect(sent).toHaveLength(2);
    });
  });

  it.effect("gives up on a branch read after three retries", () => {
    const sent: Array<RecordedHttpRequest> = [];

    return Effect.gen(function* () {
      const fiber = yield* withCodeStorage(
        Effect.flatMap(CodeStorage, (storage) =>
          Effect.fork(Effect.flip(storage.listBranches({ repository: REPOSITORY }))),
        ),
        recordingHttpClient({ sent, reply: () => problemResponse(502, "bad_gateway") }),
      );
      yield* TestClock.adjust("30 seconds");
      const error = yield* Fiber.join(fiber);

      expect(error).toMatchObject({ _tag: "CodeStorageUnavailableError", reason: "upstream" });
      expect(sent).toHaveLength(4);
    });
  });

  it.effect("does not retry a refused read", () => {
    const sent: Array<RecordedHttpRequest> = [];

    return Effect.gen(function* () {
      const error = yield* withCodeStorage(
        Effect.flatMap(CodeStorage, (storage) => storage.listBranches({ repository: REPOSITORY })),
        recordingHttpClient({ sent, reply: () => problemResponse(403, "insufficient_scope") }),
      ).pipe(Effect.flip);

      expect(error).toMatchObject({
        _tag: "CodeStorageUnauthorizedError",
        code: "insufficient_scope",
      });
      expect(sent).toHaveLength(1);
    });
  });

  it.effect("fails with an operation error when a success body cannot be read", () =>
    Effect.gen(function* () {
      const error = yield* withCodeStorage(
        Effect.flatMap(CodeStorage, (storage) => storage.listBranches({ repository: REPOSITORY })),
        recordingHttpClient({ sent: [], reply: () => jsonResponse({ branches: "nope" }) }),
      ).pipe(Effect.flip);

      expect(error).toBeInstanceOf(CodeStorageError);
      expect(error).toMatchObject({
        operation: "listBranches",
        cause: { _tag: "CodeStorageMalformedResponseCause", status: 200 },
      });
    }),
  );

  it.effect("maps a transport failure to an unavailable network error", () =>
    Effect.gen(function* () {
      const error = yield* withCodeStorage(
        Effect.flatMap(CodeStorage, (storage) => storage.createRepository({ name: REPOSITORY })),
        Layer.succeed(
          HttpClient.HttpClient,
          HttpClient.make((request) =>
            Effect.fail(new HttpClientError.RequestError({ request, reason: "Transport" })),
          ),
        ),
      ).pipe(Effect.flip);

      expect(error).toMatchObject({ _tag: "CodeStorageUnavailableError", reason: "network" });
    }),
  );

  it.effect("times out a request that never answers", () =>
    Effect.gen(function* () {
      const fiber = yield* withCodeStorage(
        Effect.flatMap(CodeStorage, (storage) =>
          Effect.fork(Effect.flip(storage.createRepository({ name: REPOSITORY }))),
        ),
        Layer.succeed(
          HttpClient.HttpClient,
          HttpClient.make(() => Effect.never),
        ),
      );
      yield* TestClock.adjust("31 seconds");
      const error = yield* Fiber.join(fiber);

      expect(error).toMatchObject({ _tag: "CodeStorageUnavailableError", reason: "timeout" });
    }),
  );

  it.effect("streams a tar.gz archive of a ref", () => {
    const sent: Array<RecordedHttpRequest> = [];

    return Effect.gen(function* () {
      const bytes = yield* withCodeStorage(
        Effect.flatMap(CodeStorage, (storage) =>
          storage
            .archive({ repository: REPOSITORY, ref: "main", prefix: "app/" })
            .pipe(Effect.flatMap(Stream.runCollect)),
        ),
        recordingHttpClient({
          sent,
          reply: () =>
            new Response(new Uint8Array([31, 139, 8]), {
              status: 200,
              headers: { "content-type": "application/gzip" },
            }),
        }),
      );

      expect(Chunk.toReadonlyArray(bytes).flatMap((chunk) => [...chunk])).toStrictEqual([
        31, 139, 8,
      ]);
      expect(sent[0]?.method).toBe("POST");
      expect(sent[0]?.url).toBe(`${API}/repos/${ENCODED_REPOSITORY}/archive`);
      expect(sent[0]?.body).toStrictEqual({ ref: "main", archive: { prefix: "app/" } });
      expect(bearerClaims(sent[0])).toMatchObject({ repo: REPOSITORY, scopes: ["git:read"] });
    });
  });

  it.effect("fails to open an archive of a missing repository before any bytes stream", () =>
    Effect.gen(function* () {
      const error = yield* withCodeStorage(
        Effect.flatMap(CodeStorage, (storage) =>
          storage.archive({ repository: REPOSITORY, ref: "main" }),
        ),
        recordingHttpClient({ sent: [], reply: () => problemResponse(404, "ref_not_found") }),
      ).pipe(Effect.flip);

      expect(error).toMatchObject({ _tag: "CodeStorageNotFoundError", code: "ref_not_found" });
    }),
  );

  it.effect("triggers an upstream pull with a git:write token", () => {
    const sent: Array<RecordedHttpRequest> = [];

    return Effect.gen(function* () {
      yield* withCodeStorage(
        Effect.flatMap(CodeStorage, (storage) => storage.pullUpstream(REPOSITORY)),
        recordingHttpClient({
          sent,
          reply: () => jsonResponse({ message: "Repository sync initiated successfully" }, 202),
        }),
      );

      expect(sent[0]?.method).toBe("POST");
      expect(sent[0]?.url).toBe(`${API}/repos/${ENCODED_REPOSITORY}/upstream/pull`);
      expect(sent[0]?.body).toBeNull();
      expect(bearerClaims(sent[0])).toMatchObject({ repo: REPOSITORY, scopes: ["git:write"] });
    });
  });

  it.effect("detaches an upstream with a repo:write token", () => {
    const sent: Array<RecordedHttpRequest> = [];

    return Effect.gen(function* () {
      yield* withCodeStorage(
        Effect.flatMap(CodeStorage, (storage) => storage.detachUpstream(REPOSITORY)),
        recordingHttpClient({
          sent,
          reply: () => jsonResponse({ message: "repository detached" }),
        }),
      );

      expect(sent[0]?.method).toBe("DELETE");
      expect(sent[0]?.url).toBe(`${API}/repos/${ENCODED_REPOSITORY}/upstream`);
      expect(bearerClaims(sent[0])).toMatchObject({ repo: REPOSITORY, scopes: ["repo:write"] });
    });
  });

  it.effect("mints a short-lived write credential for one repository without a request", () => {
    const sent: Array<RecordedHttpRequest> = [];

    return Effect.gen(function* () {
      yield* TestClock.setTime(NOW);

      const credential = yield* withCodeStorage(
        Effect.flatMap(CodeStorage, (storage) =>
          storage.mintGitCredential({
            repository: REPOSITORY,
            access: "write",
            refPolicies: [{ pattern: "*", ops: ["no-force-push"] }],
          }),
        ),
        recordingHttpClient({ sent, reply: () => jsonResponse({}) }),
      );
      const password = Redacted.value(credential.password);

      expect(sent).toHaveLength(0);
      expect(credential.username).toBe("t");
      expect(credential.remoteUrl).toBe(`https://reintersect.code.storage/${REPOSITORY}.git`);
      expect(credential.expiresAt).toStrictEqual(new Date(NOW + 600_000));
      expect(claimsOf(password)).toStrictEqual({
        iss: "reintersect",
        sub: "reintersect.mintGitCredential",
        repo: REPOSITORY,
        scopes: ["git:read", "git:write"],
        refs: [["*", ["no-force-push"]]],
        iat: NOW_SECONDS,
        exp: NOW_SECONDS + 600,
      });
      expect(Redacted.value(credential.authorization)).toBe(
        `Basic ${Buffer.from(`t:${password}`).toString("base64")}`,
      );
      expect(String(credential.password)).not.toContain(password);
    });
  });

  it.effect("mints a read credential for the import namespace", () =>
    Effect.gen(function* () {
      const credential = yield* withCodeStorage(
        Effect.flatMap(CodeStorage, (storage) =>
          storage.mintGitCredential({
            repository: REPOSITORY,
            access: "read",
            namespace: "import",
          }),
        ),
        recordingHttpClient({ sent: [], reply: () => jsonResponse({}) }),
      );

      expect(credential.remoteUrl).toBe(
        `https://reintersect.code.storage/${REPOSITORY}+import.git`,
      );
      expect(claimsOf(Redacted.value(credential.password))).toMatchObject({ scopes: ["git:read"] });
      expect(claimsOf(Redacted.value(credential.password))).not.toHaveProperty("refs");
    }),
  );

  it.effect("keeps tokens off trace spans", () => {
    const sent: Array<RecordedHttpRequest> = [];

    return Effect.gen(function* () {
      const { spans } = yield* withRecordedSpans(
        withCodeStorage(
          Effect.flatMap(CodeStorage, (storage) =>
            storage.listBranches({ repository: REPOSITORY }),
          ),
          recordingHttpClient({
            sent,
            reply: () => jsonResponse({ branches: [], has_more: false }),
          }),
        ),
      );
      const token = (sent[0]?.authorization ?? "").replace(/^Bearer /, "");
      const attributes = spans.flatMap((span) => [...span.attributes]);

      expect(token.length).toBeGreaterThan(0);
      expect(attributes).toContainEqual(["code_storage.repository", REPOSITORY]);
      expect(attributes.some(([, value]) => String(value).includes(token))).toBe(false);
    });
  });
});
