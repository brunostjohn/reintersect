import type { HandedBranchTarget } from "./githubCodingBranches";
import type { GithubTreeEntry } from "./githubCodingGitData";
import { Buffer } from "node:buffer";
import { generateKeyPairSync } from "node:crypto";
import {
  HttpBody,
  HttpClient,
  type HttpClientRequest,
  HttpClientResponse,
  KeyValueStore,
} from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import {
  IntegrationAdapterError,
  IntegrationFailedToExecuteRequestCause,
} from "@reintersect/effect/errors";
import { RedisClientService, WorkspaceIntegrations } from "@reintersect/effect/services";
import { AnalyticsTestLayer, AppSecretsEncryptionTestLayer } from "@reintersect/effect/test";
import { ConfigProvider, type Context, Effect, Either, Layer, Option, Redacted } from "effect";
import { GithubCoding } from "./githubCoding";
import {
  SANDBOX_GITHUB_PERMISSIONS,
  SANDBOX_GITHUB_READ_PERMISSIONS,
} from "./githubCodingInstallation";
import {
  ANNOTATION_LIMIT,
  ANNOTATION_MESSAGE_CHAR_LIMIT,
  BODY_CHAR_LIMIT,
  LATEST_REVIEW_COMMENT_LIMIT,
} from "./githubCodingPullRequestSchemas";

const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });

const APP_PRIVATE_KEY = Buffer.from(
  privateKey.export({ type: "pkcs1", format: "pem" }).toString(),
  "utf8",
).toString("base64");

const repository = {
  repositoryId: "123",
  owner: "acme",
  name: "widget",
  fullName: "acme/widget",
  defaultBranch: "main",
  private: true,
};

const pullRequest = (overrides: Record<string, unknown> = {}) => ({
  number: 42,
  title: "Existing work",
  html_url: "https://github.com/acme/widget/pull/42",
  draft: true,
  state: "open",
  user: {
    id: 515_151,
    login: "reintersect-dev[bot]",
    avatar_url: "https://avatars.githubusercontent.com/in/515151?v=4",
  },
  head: { ref: "reintersect/fix-command-streaming", sha: "previous-remote-head" },
  base: { ref: "main" },
  ...overrides,
});

const jsonResponse = (request: HttpClientRequest.HttpClientRequest, body: unknown) =>
  HttpClientResponse.fromWeb(
    request,
    new Response(JSON.stringify(body), {
      status: 200,
      headers: { "content-type": "application/json" },
    }),
  );

const jsonBody = (request: HttpClientRequest.HttpClientRequest) => {
  expect(HttpBody.isHttpBody(request.body)).toBe(true);
  expect(request.body._tag).toBe("Uint8Array");

  return JSON.parse(new TextDecoder().decode((request.body as HttpBody.Uint8Array).body));
};

const requestBody = (
  requests: ReadonlyArray<HttpClientRequest.HttpClientRequest>,
  predicate: (request: HttpClientRequest.HttpClientRequest) => boolean,
) => {
  const request = requests.find(predicate);
  expect(request).toBeDefined();

  return jsonBody(request as HttpClientRequest.HttpClientRequest);
};

interface PullRequestStatusFixture {
  readonly detail?: Record<string, unknown>;
  readonly checkRuns?: ReadonlyArray<Record<string, unknown>>;
  readonly statuses?: ReadonlyArray<Record<string, unknown>>;
  readonly reviews?: ReadonlyArray<Record<string, unknown>>;
  readonly comments?: ReadonlyArray<Record<string, unknown>>;
  readonly annotations?: ReadonlyArray<Record<string, unknown>>;
  readonly annotationsMissing?: boolean;
}

interface GithubResponseOptions {
  readonly branchExists?: boolean;
  readonly emptyRepository?: boolean;
  readonly pullRequestStatus?: PullRequestStatusFixture;
  readonly configurationPresent?: boolean;
  readonly existingDrafts?: ReadonlyArray<Record<string, unknown>>;
  readonly baseTreeEntries?: ReadonlyArray<Record<string, unknown>>;
  readonly occupiedConfigurationBranches?: ReadonlyArray<string>;
  readonly publishedTreeEntries?: ReadonlyArray<Record<string, unknown>>;
  readonly remoteHeadSha?: string;
  readonly remoteCommit?: Record<string, unknown>;
  readonly createdPullRequest?: Record<string, unknown>;
  readonly createdPullRequestUserId?: number;
  readonly protectedRules?: ReadonlyArray<{ readonly type: string }>;
  readonly treeShas?: ReadonlyArray<string>;
  readonly mintStatus?: number;
  readonly listStatuses?: ReadonlyArray<number>;
  readonly graphql?: Record<string, unknown>;
}

interface TestLayerOptions extends GithubResponseOptions {
  readonly integrationMissing?: boolean;
  readonly integrationStatus?: string;
  readonly refreshFails?: boolean;
  readonly refreshCalls?: Array<Record<string, unknown>>;
  readonly refreshFailures?: Array<unknown>;
  readonly refreshRefusedWith?: number;
  readonly refreshRejectedWith?: number;
}

const isPost = (method: string, suffix: string) => (request: HttpClientRequest.HttpClientRequest) =>
  request.method === method && request.url.endsWith(suffix);

const PULL_REQUEST_DETAIL = {
  number: 42,
  title: "Existing work",
  html_url: "https://github.com/acme/widget/pull/42",
  draft: true,
  state: "open",
  user: { id: 4, login: "octocat", avatar_url: "https://avatars.githubusercontent.com/u/4?v=4" },
  mergeable: true,
  mergeable_state: "clean",
  updated_at: "2026-09-10T12:00:00Z",
  head: { ref: "reintersect/fix-command-streaming", sha: "head-sha" },
};

const pullRequestStatusResponse = (
  request: HttpClientRequest.HttpClientRequest,
  fixture: PullRequestStatusFixture,
) => {
  if (request.method === "GET" && request.url.endsWith("/pulls/42")) {
    return jsonResponse(request, { ...PULL_REQUEST_DETAIL, ...fixture.detail });
  }
  if (request.url.includes("/check-runs/") && request.url.includes("/annotations")) {
    return fixture.annotationsMissing === true
      ? HttpClientResponse.fromWeb(request, new Response("{}", { status: 404 }))
      : jsonResponse(request, fixture.annotations ?? []);
  }
  if (request.url.includes("/check-runs?")) {
    return jsonResponse(request, { check_runs: fixture.checkRuns ?? [] });
  }
  if (request.url.endsWith("/status")) {
    return jsonResponse(request, { statuses: fixture.statuses ?? [] });
  }
  if (request.url.includes("/pulls/42/reviews")) {
    return jsonResponse(request, fixture.reviews ?? []);
  }
  if (request.url.includes("/pulls/42/comments")) {
    return jsonResponse(request, fixture.comments ?? []);
  }

  return undefined;
};

const githubResponse = (
  request: HttpClientRequest.HttpClientRequest,
  existingPullRequest: Record<string, unknown>,
  requests: ReadonlyArray<HttpClientRequest.HttpClientRequest>,
  options: GithubResponseOptions,
  // biome-ignore lint/complexity/noExcessiveCognitiveComplexity: one static test transport keeps request ordering explicit
) => {
  const requestCount = requests.length;
  if (options.pullRequestStatus !== undefined) {
    const status = pullRequestStatusResponse(request, options.pullRequestStatus);
    if (status !== undefined) return status;
  }
  if (request.url.endsWith("/graphql")) {
    return jsonResponse(
      request,
      options.graphql ?? {
        data: { markPullRequestReadyForReview: { pullRequest: { isDraft: false } } },
      },
    );
  }
  if (request.url.endsWith("/issues/42/comments")) {
    return jsonResponse(request, { id: 9001 });
  }
  if (
    request.method === "PATCH" &&
    request.url.endsWith("/pulls/42") &&
    jsonBody(request).state === "closed"
  ) {
    return jsonResponse(request, { ...existingPullRequest, state: "closed" });
  }
  if (request.url.endsWith("/access_tokens")) {
    return options.mintStatus === undefined
      ? jsonResponse(request, { token: "ghs_sandbox", expires_at: "2026-09-12T13:00:00Z" })
      : HttpClientResponse.fromWeb(
          request,
          new Response(JSON.stringify({ message: "GitHub rejected the permissions." }), {
            status: options.mintStatus,
            headers: { "content-type": "application/json" },
          }),
        );
  }
  if (request.url.endsWith("/apps/reintersect-dev")) {
    return jsonResponse(request, { id: 424_242, slug: "reintersect-dev" });
  }
  if (request.url.endsWith("/users/reintersect-dev%5Bbot%5D")) {
    return jsonResponse(request, { id: 515_151, login: "reintersect-dev[bot]" });
  }
  if (request.url.includes("/installation/repositories")) {
    const status =
      options.listStatuses?.[
        requests.filter(({ url }) => url.includes("/installation/repositories")).length - 1
      ];
    if (status !== undefined) {
      return HttpClientResponse.fromWeb(
        request,
        new Response(JSON.stringify({ message: "GitHub is unavailable." }), {
          status,
          headers: { "content-type": "application/json" },
        }),
      );
    }

    return jsonResponse(request, {
      total_count: 1,
      repositories: [
        {
          id: 123,
          name: "widget",
          full_name: "acme/widget",
          private: true,
          default_branch: "main",
          clone_url: "https://github.com/acme/widget.git",
          owner: { login: "acme" },
        },
      ],
    });
  }
  if (/\/repositories\/\d+$/.test(request.url)) {
    return jsonResponse(request, {
      id: 123,
      name: "widget",
      full_name: "acme/widget",
      private: true,
      default_branch: "main",
      clone_url: "https://github.com/acme/widget.git",
      owner: { login: "acme" },
    });
  }

  if (request.url.endsWith("/branches/main")) {
    return jsonResponse(request, { commit: { sha: "latest-default-sha" } });
  }
  if (request.url.includes("/rules/branches/")) {
    return jsonResponse(request, options.protectedRules ?? []);
  }
  if (request.url.includes("/contents/reintersect.toml?ref=")) {
    return options.configurationPresent
      ? jsonResponse(request, { name: "reintersect.toml" })
      : HttpClientResponse.fromWeb(request, new Response("{}", { status: 404 }));
  }
  if (request.url.includes("/git/ref/heads/reintersect%2Fconfigure-agent-workspace")) {
    const branch = decodeURIComponent(request.url.split("/git/ref/heads/")[1] ?? "");

    return options.occupiedConfigurationBranches?.includes(branch)
      ? jsonResponse(request, {
          ref: `refs/heads/${branch}`,
          object: { sha: "configuration-head", type: "commit" },
        })
      : HttpClientResponse.fromWeb(request, new Response("{}", { status: 404 }));
  }

  if (options.emptyRepository !== undefined && request.url.endsWith("/git/ref/heads/main")) {
    return options.emptyRepository
      ? HttpClientResponse.fromWeb(
          request,
          new Response(JSON.stringify({ message: "Git Repository is empty." }), {
            status: 409,
            headers: { "content-type": "application/json" },
          }),
        )
      : jsonResponse(request, {
          ref: "refs/heads/main",
          object: { sha: "their-first-commit", type: "commit" },
        });
  }

  if (request.url.includes("/pulls?")) {
    return jsonResponse(request, options.existingDrafts ?? []);
  }
  if (request.url.endsWith("/git/commits/base-sha")) {
    return jsonResponse(request, { sha: "base-sha", tree: { sha: "base-tree" } });
  }
  if (request.url.endsWith("/git/blobs")) {
    return jsonResponse(request, { sha: `uploaded-${requestCount}` });
  }
  if (request.url.endsWith("/git/trees")) {
    const index = requests.filter(isPost("POST", "/git/trees")).length - 1;

    return jsonResponse(request, { sha: options.treeShas?.[index] ?? `tree-${index + 1}` });
  }
  if (request.url.endsWith("/git/ref/heads/reintersect%2Ffix-command-streaming")) {
    if (options.branchExists === false) {
      return HttpClientResponse.fromWeb(request, new Response("{}", { status: 404 }));
    }

    return jsonResponse(request, {
      ref: "refs/heads/reintersect/fix-command-streaming",
      object: { sha: options.remoteHeadSha ?? "previous-remote-head", type: "commit" },
    });
  }
  if (request.url.endsWith("/git/commits/previous-remote-head")) {
    return jsonResponse(request, {
      sha: "previous-remote-head",
      tree: { sha: "previous-tree" },
      ...options.remoteCommit,
    });
  }
  const baseTreeEntries = options.baseTreeEntries ?? [
    { path: "README.md", mode: "100644", type: "blob", sha: "base-blob" },
  ];

  if (request.url.endsWith("/git/trees/base-tree?recursive=1")) {
    return jsonResponse(request, { sha: "base-tree", truncated: false, tree: baseTreeEntries });
  }
  if (request.url.includes("/git/trees/") && request.url.endsWith("?recursive=1")) {
    return jsonResponse(request, {
      sha: "previous-tree",
      truncated: false,
      tree:
        options.publishedTreeEntries ??
        baseTreeEntries.map((entry) =>
          entry.path === "README.md" ? { ...entry, sha: "previous-blob" } : entry,
        ),
    });
  }
  if (request.url.endsWith("/git/commits")) {
    const index = requests.filter(isPost("POST", "/git/commits")).length - 1;

    return jsonResponse(request, {
      sha: `commit-${index + 1}`,
      tree: { sha: jsonBody(request).tree },
    });
  }
  if (request.url.includes("/git/refs")) {
    return jsonResponse(request, {
      ref: "refs/heads/reintersect/fix-command-streaming",
      object: { sha: jsonBody(request).sha, type: "commit" },
    });
  }

  if (!(request.method === "POST" && request.url.endsWith("/pulls"))) {
    return jsonResponse(request, existingPullRequest);
  }

  const created = options.createdPullRequest ?? existingPullRequest;

  return jsonResponse(
    request,
    options.createdPullRequestUserId === undefined
      ? created
      : { ...created, user: { id: options.createdPullRequestUserId, login: "different-app[bot]" } },
  );
};

const testLayer = (
  existingPullRequest: Record<string, unknown>,
  requests: Array<HttpClientRequest.HttpClientRequest> = [],
  options: TestLayerOptions = {},
) => {
  const http = HttpClient.make((request: HttpClientRequest.HttpClientRequest) => {
    requests.push(request);

    return Effect.succeed(githubResponse(request, existingPullRequest, requests, options));
  });

  return GithubCoding.Default.pipe(
    Layer.provideMerge(
      Layer.mergeAll(
        AppSecretsEncryptionTestLayer,
        Layer.succeed(HttpClient.HttpClient, http),
        Layer.succeed(PrismaService, {
          workspaceIntegration: {
            findUnique: () =>
              options.integrationMissing
                ? Effect.succeed(null)
                : Effect.succeed({
                    status: options.integrationStatus ?? "Active",
                    githubProviderSpecifics: {
                      installationId: "installation-1",
                      accessToken: "test-token",
                      expiresAt: null,
                      suspendedAt: null,
                      revokedAt: null,
                    },
                  }),
            updateMany: (call: unknown) => {
              options.refreshFailures?.push(call);

              return Effect.succeed({ count: 0 });
            },
          },
          member: { findFirst: () => Effect.succeed(null) },
        } as unknown as PrismaService),
        Layer.succeed(WorkspaceIntegrations, {
          ensureFreshForOrg: (input: Record<string, unknown>) =>
            Effect.suspend(() => {
              options.refreshCalls?.push(input);

              if (options.refreshRejectedWith !== undefined) {
                return Effect.fail(
                  new IntegrationAdapterError({
                    cause: new IntegrationFailedToExecuteRequestCause({
                      originalError: Option.none(),
                      status: options.refreshRejectedWith,
                    }),
                  }),
                );
              }

              if (options.refreshRefusedWith !== undefined) {
                return Effect.succeed([
                  {
                    provider: "Github",
                    outcome: Either.left(
                      new IntegrationAdapterError({
                        cause: new IntegrationFailedToExecuteRequestCause({
                          originalError: Option.none(),
                          status: options.refreshRefusedWith,
                        }),
                      }),
                    ),
                  },
                ]);
              }

              return Effect.succeed(
                options.refreshFails === true
                  ? [{ provider: "Github", outcome: Either.left({ _tag: "IntegrationsError" }) }]
                  : [],
              );
            }),
        } as unknown as Context.Tag.Service<typeof WorkspaceIntegrations>),
        KeyValueStore.layerMemory,
        Layer.succeed(RedisClientService, {
          expire: () => Effect.void,
        } as unknown as RedisClientService),
        AnalyticsTestLayer,
      ),
    ),
    Layer.provide(
      Layer.setConfigProvider(
        ConfigProvider.fromMap(
          new Map([
            ["GITHUB_APP_SLUG", "reintersect-dev"],
            ["GITHUB_APP_ID", "424242"],
            ["GITHUB_APP_PRIVATE_KEY", APP_PRIVATE_KEY],
          ]),
        ),
      ),
    ),
  );
};

const indexEntry = {
  path: "src/index.ts",
  mode: "100755",
  type: "blob",
  sha: "local-blob",
  contentBase64: "Y29uc29sZS5sb2coMSk7Cg==",
} as const;

const DEFAULT_AUTHOR = {
  name: "Reintersect User",
  email: "user@example.com",
  date: "2026-09-04T10:00:00Z",
} as const;

const DEFAULT_COMMITTER = {
  name: "Reintersect Agent",
  email: "agent@reintersect.com",
  date: "2026-09-04T10:00:01Z",
} as const;

const attributedCommit = (options: {
  readonly message: string;
  readonly entries: ReadonlyArray<GithubTreeEntry>;
  readonly authorDate?: string;
  readonly committerDate?: string;
}) => ({
  ...options,
  author: { ...DEFAULT_AUTHOR, date: options.authorDate ?? DEFAULT_AUTHOR.date },
  committer: { ...DEFAULT_COMMITTER, date: options.committerDate ?? DEFAULT_COMMITTER.date },
});

const publishOptions = {
  orgId: "org-1",
  repository,
  branch: "reintersect/fix-command-streaming",
  baseSha: "base-sha",
} as const;

const isStoredPatch = ({ method, url }: HttpClientRequest.HttpClientRequest) =>
  method === "PATCH" && url.endsWith("/pulls/42");

interface SubmitStoredOptions {
  readonly publishedHeadSha?: string;
  readonly requests?: Array<HttpClientRequest.HttpClientRequest>;
  readonly transport?: TestLayerOptions;
}

const submitStored = (existing: Record<string, unknown>, options: SubmitStoredOptions = {}) =>
  Effect.gen(function* () {
    const github = yield* GithubCoding;

    return yield* github.submitDraftPullRequest({
      orgId: "org-1",
      repository,
      branch: "reintersect/fix-command-streaming",
      title: "Fix command streaming",
      body: "Keeps command output visible while a turn is running.",
      pullRequestNumber: 42,
      publishedHeadSha: options.publishedHeadSha ?? "previous-remote-head",
    });
  }).pipe(Effect.provide(testLayer(existing, options.requests, options.transport)));

const submitExisting = (existing: Record<string, unknown>) =>
  submitStored(existing).pipe(Effect.flip);

const behindClosedPullRequest = pullRequest({
  state: "closed",
  head: { ref: "reintersect/fix-command-streaming", sha: "older-head" },
});

const labelledHead = {
  ref: "reintersect/fix-command-streaming",
  sha: "previous-remote-head",
  label: "acme:reintersect/fix-command-streaming",
};

describe("GithubCoding", () => {
  it.effect("resolves the configured GitHub App bot identity for commits", () => {
    const requests: Array<HttpClientRequest.HttpClientRequest> = [];

    return Effect.gen(function* () {
      const github = yield* GithubCoding;
      const identity = yield* github.agentIdentity("org-1");

      expect(identity).toEqual({
        name: "Reintersect Agent",
        email: "515151+reintersect-dev[bot]@users.noreply.github.com",
      });
      expect(
        requests
          .map(({ method, url }) => `${method} ${url}`)
          .filter((request) => request.includes("/apps/") || request.includes("/users/")),
      ).toEqual([
        "GET https://api.github.com/apps/reintersect-dev",
        "GET https://api.github.com/users/reintersect-dev%5Bbot%5D",
      ]);
    }).pipe(Effect.provide(testLayer(pullRequest(), requests)));
  });

  it.effect("rejects the default branch before making any GitHub requests", () =>
    Effect.gen(function* () {
      const github = yield* GithubCoding;
      const error = yield* github
        .assertBranchWritable({
          repository,
          branch: "main",
        })
        .pipe(Effect.flip);

      expect(error._tag).toBe("CodingProtectedBranchError");
    }).pipe(Effect.provide(testLayer(pullRequest()))),
  );

  it.effect("checks branches for active protection rules before publication", () => {
    const requests: Array<HttpClientRequest.HttpClientRequest> = [];

    return Effect.gen(function* () {
      const github = yield* GithubCoding;

      yield* github.publishBranch({
        ...publishOptions,
        publishedHeadSha: null,
        commits: [
          attributedCommit({
            message: "fix(agent): check branch protection",
            entries: [indexEntry],
          }),
        ],
      });

      expect(requests.some(({ url }) => url.includes("/rules/branches/"))).toBe(true);
    }).pipe(Effect.provide(testLayer(pullRequest(), requests, { branchExists: false })));
  });

  it.effect("rejects an actively protected branch before Git writes", () => {
    const requests: Array<HttpClientRequest.HttpClientRequest> = [];

    return Effect.gen(function* () {
      const github = yield* GithubCoding;
      const error = yield* github
        .publishBranch({
          ...publishOptions,
          publishedHeadSha: null,
          commits: [
            attributedCommit({
              message: "fix(agent): reject branch protection",
              entries: [indexEntry],
            }),
          ],
        })
        .pipe(Effect.flip);

      expect(error._tag).toBe("CodingProtectedBranchError");
      expect(requests.some(({ url }) => url.includes("/git/blobs"))).toBe(false);
      expect(requests.some(({ url }) => url.includes("/git/refs"))).toBe(false);
    }).pipe(
      Effect.provide(
        testLayer(pullRequest(), requests, {
          protectedRules: [{ type: "required_status_checks" }],
        }),
      ),
    );
  });

  it.effect("reports whether the latest default branch has workspace configuration", () =>
    Effect.gen(function* () {
      const github = yield* GithubCoding;
      const missing = yield* github.inspectDefaultBranch({
        orgId: "org-1",
        repositoryId: "123",
      });

      expect(missing).toMatchObject({
        baseSha: "latest-default-sha",
        configurationPresent: false,
      });
    }).pipe(Effect.provide(testLayer(pullRequest()))),
  );

  it.effect("chooses the smallest available configuration branch suffix", () =>
    Effect.gen(function* () {
      const github = yield* GithubCoding;
      const branch = yield* github.selectConfigurationBranch({
        orgId: "org-1",
        repositoryId: "123",
      });

      expect(branch).toBe("reintersect/configure-agent-workspace-3");
    }).pipe(
      Effect.provide(
        testLayer(pullRequest(), [], {
          occupiedConfigurationBranches: [
            "reintersect/configure-agent-workspace",
            "reintersect/configure-agent-workspace-2",
          ],
        }),
      ),
    ),
  );

  it.effect("updates a stored pull request a reviewer marked ready", () => {
    const requests: Array<HttpClientRequest.HttpClientRequest> = [];

    return submitStored(pullRequest({ draft: false }), { requests }).pipe(
      Effect.tap((result) =>
        Effect.sync(() => {
          expect(result).toMatchObject({ number: 42, draft: false, state: "open" });
          expect(result.status).toBe("updated");
          expect(requestBody(requests, isStoredPatch)).toStrictEqual({
            title: "Fix command streaming",
            body: "Keeps command output visible while a turn is running.",
          });
          expect(requests.some(isPost("POST", "/pulls"))).toBe(false);
        }),
      ),
    );
  });

  it.effect("keeps a stored pull request that a reviewer retargeted at another base", () => {
    const requests: Array<HttpClientRequest.HttpClientRequest> = [];

    return submitStored(pullRequest({ base: { ref: "develop" } }), { requests }).pipe(
      Effect.tap((result) =>
        Effect.sync(() => {
          expect(result.status).toBe("updated");
          expect(requestBody(requests, isStoredPatch)).toStrictEqual({
            title: "Fix command streaming",
            body: "Keeps command output visible while a turn is running.",
          });
          expect(requests.some(isPost("POST", "/pulls"))).toBe(false);
        }),
      ),
    );
  });

  it.effect("rejects a stored pull request on another branch", () =>
    submitExisting(
      pullRequest({ head: { ref: "reintersect/another-task", sha: "previous-remote-head" } }),
    ).pipe(
      Effect.tap((error) =>
        Effect.sync(() => {
          expect(error).toMatchObject({
            _tag: "CodingGithubUnavailableError",
            operation: "update the pull request",
          });
        }),
      ),
    ),
  );

  it.effect("opens a new draft when a closed pull request's head is behind the branch tip", () => {
    const requests: Array<HttpClientRequest.HttpClientRequest> = [];

    return submitStored(behindClosedPullRequest, {
      requests,
      transport: { createdPullRequest: pullRequest({ number: 43 }) },
    }).pipe(
      Effect.tap((result) =>
        Effect.sync(() => {
          expect(result).toMatchObject({ number: 43, status: "recreated", previousNumber: 42 });
          expect(requestBody(requests, isPost("POST", "/pulls"))).toMatchObject({ draft: true });
          expect(requests.some(isStoredPatch)).toBe(false);
        }),
      ),
    );
  });

  it.effect("recreates on a retry after a failed create", () => {
    const requests: Array<HttpClientRequest.HttpClientRequest> = [];

    return Effect.gen(function* () {
      const failure = yield* submitStored(behindClosedPullRequest, {
        transport: {
          createdPullRequest: pullRequest({ number: 43 }),
          createdPullRequestUserId: 999,
        },
      }).pipe(Effect.flip);

      expect({ ...failure }).toMatchObject({
        _tag: "CodingGithubUnavailableError",
        operation: "verify the draft pull request creator",
      });

      const result = yield* submitStored(behindClosedPullRequest, {
        requests,
        transport: { createdPullRequest: pullRequest({ number: 43 }) },
      });

      expect(result).toMatchObject({ number: 43, status: "recreated", previousNumber: 42 });
      expect(requests.some(isStoredPatch)).toBe(false);
    });
  });

  it.effect("leaves a closed pull request untouched when its head matches the branch tip", () => {
    const requests: Array<HttpClientRequest.HttpClientRequest> = [];

    return submitStored(pullRequest({ state: "closed" }), { requests }).pipe(
      Effect.tap((result) =>
        Effect.sync(() => {
          expect(result).toMatchObject({ number: 42, status: "updated", state: "closed" });
          expect(requests.some(isStoredPatch)).toBe(false);
          expect(requests.some(isPost("POST", "/pulls"))).toBe(false);
        }),
      ),
    );
  });

  it.effect("leaves a merged pull request untouched when its head matches the branch tip", () => {
    const requests: Array<HttpClientRequest.HttpClientRequest> = [];

    return submitStored(pullRequest({ state: "closed", merged: true }), { requests }).pipe(
      Effect.tap((result) =>
        Effect.sync(() => {
          expect(result).toMatchObject({ number: 42, status: "updated", state: "merged" });
          expect(requests.some(isStoredPatch)).toBe(false);
          expect(requests.some(isPost("POST", "/pulls"))).toBe(false);
        }),
      ),
    );
  });

  it.effect("opens a new draft when a merged pull request's head is behind the branch tip", () => {
    const requests: Array<HttpClientRequest.HttpClientRequest> = [];

    return submitStored(
      pullRequest({
        state: "closed",
        merged: true,
        head: { ref: "reintersect/fix-command-streaming", sha: "older-head" },
      }),
      { requests, transport: { createdPullRequest: pullRequest({ number: 43 }) } },
    ).pipe(
      Effect.tap((result) =>
        Effect.sync(() => {
          expect(result).toMatchObject({
            number: 43,
            status: "recreated",
            previousNumber: 42,
            state: "open",
          });
          expect(requests.some(isPost("POST", "/pulls"))).toBe(true);
        }),
      ),
    );
  });

  it.effect("discovers and updates an existing exact draft pull request", () => {
    const requests: Array<HttpClientRequest.HttpClientRequest> = [];
    const existingDraft = pullRequest({ head: labelledHead });

    return Effect.gen(function* () {
      const github = yield* GithubCoding;
      const result = yield* github.submitDraftPullRequest({
        orgId: "org-1",
        repository,
        branch: "reintersect/fix-command-streaming",
        title: "Fix command streaming",
        body: "Updates the recovered draft.",
        pullRequestNumber: null,
        publishedHeadSha: "previous-remote-head",
      });

      expect(result.number).toBe(42);
      expect(result.status).toBe("updated");
      expect(requests.some(isStoredPatch)).toBe(true);
      expect(requests.some(({ method, url }) => method === "POST" && url.endsWith("/pulls"))).toBe(
        false,
      );
      expect(requests.some(({ url }) => url.includes("/apps/") || url.includes("/users/"))).toBe(
        false,
      );
    }).pipe(
      Effect.provide(
        testLayer(existingDraft, requests, {
          existingDrafts: [existingDraft],
        }),
      ),
    );
  });

  it.effect("discovers an open pull request a reviewer readied and retargeted", () => {
    const requests: Array<HttpClientRequest.HttpClientRequest> = [];
    const readied = pullRequest({ draft: false, head: labelledHead, base: { ref: "develop" } });

    return Effect.gen(function* () {
      const github = yield* GithubCoding;
      const result = yield* github.submitDraftPullRequest({
        orgId: "org-1",
        repository,
        branch: "reintersect/fix-command-streaming",
        title: "Fix command streaming",
        body: "Updates the readied pull request.",
        pullRequestNumber: null,
        publishedHeadSha: "previous-remote-head",
      });

      expect(result).toMatchObject({ number: 42, status: "updated", draft: false });
      expect(requests.some(isStoredPatch)).toBe(true);
      expect(requests.some(isPost("POST", "/pulls"))).toBe(false);
      expect(requests.find(({ url }) => url.includes("/pulls?"))?.url).not.toContain("&base=");
    }).pipe(Effect.provide(testLayer(readied, requests, { existingDrafts: [readied] })));
  });

  it.effect("creates a draft pull request when no matching draft exists", () => {
    const requests: Array<HttpClientRequest.HttpClientRequest> = [];

    return Effect.gen(function* () {
      const github = yield* GithubCoding;
      const result = yield* github.submitDraftPullRequest({
        orgId: "org-1",
        repository,
        branch: "reintersect/fix-command-streaming",
        title: "Fix command streaming",
        body: "Opens the first draft.",
        pullRequestNumber: null,
        publishedHeadSha: "previous-remote-head",
      });

      expect(result).toMatchObject({ number: 42, status: "created", draft: true, state: "open" });
      expect(result.author).toStrictEqual({
        login: "reintersect-dev[bot]",
        name: "Reintersect-dev",
        avatarUrl: "https://avatars.githubusercontent.com/in/515151?v=4",
      });
      expect(requests.some(isPost("POST", "/pulls"))).toBe(true);
      expect(
        requests.some(
          ({ method, url }) => method === "GET" && url.endsWith("/apps/reintersect-dev"),
        ),
      ).toBe(true);
      expect(
        requests.some(
          ({ method, url }) => method === "GET" && url.endsWith("/users/reintersect-dev%5Bbot%5D"),
        ),
      ).toBe(true);
      expect(requests.some(({ method }) => method === "PATCH")).toBe(false);
    }).pipe(Effect.provide(testLayer(pullRequest(), requests, { existingDrafts: [] })));
  });

  it.effect("rejects a created pull request attributed to another app", () =>
    Effect.gen(function* () {
      const github = yield* GithubCoding;
      const error = yield* github
        .submitDraftPullRequest({
          orgId: "org-1",
          repository,
          branch: "reintersect/fix-command-streaming",
          title: "Reject the wrong creator",
          body: "The creator must be the configured app.",
          pullRequestNumber: null,
          publishedHeadSha: "previous-remote-head",
        })
        .pipe(Effect.flip);

      expect(error).toMatchObject({
        _tag: "CodingGithubUnavailableError",
        operation: "verify the draft pull request creator",
      });
    }).pipe(
      Effect.provide(
        testLayer(pullRequest(), [], { createdPullRequestUserId: 999, existingDrafts: [] }),
      ),
    ),
  );

  it.effect("publishes blobs, modes, symlinks, gitlinks, and deletions through Git Data", () => {
    const requests: Array<HttpClientRequest.HttpClientRequest> = [];

    return Effect.gen(function* () {
      const github = yield* GithubCoding;
      const sha = yield* github.publishBranch({
        ...publishOptions,
        publishedHeadSha: null,
        commits: [
          attributedCommit({
            message: "fix(agent): secure publication",
            entries: [
              indexEntry,
              {
                path: "current",
                mode: "120000",
                type: "blob",
                sha: "local-link",
                contentBase64: "cmVsZWFzZXMvY3VycmVudA==",
              },
              {
                path: "vendor/module",
                mode: "160000",
                type: "commit",
                sha: "1111111111111111111111111111111111111111",
              },
              { path: "removed.txt", mode: "100644", type: "blob", sha: null },
            ],
          }),
        ],
      });

      expect(sha).toBe("commit-1");
      expect(requests.some(({ url }) => url.includes("/git/blobs"))).toBe(true);
      expect(requests.some(({ url }) => url.includes("/git/trees"))).toBe(true);
      expect(requests.some(({ url }) => url.includes("/git/commits"))).toBe(true);
      expect(requests.some(({ url }) => url.includes("/git/refs"))).toBe(true);

      expect(requestBody(requests, ({ url }) => url.endsWith("/git/trees"))).toMatchObject({
        base_tree: "base-tree",
        tree: [
          { path: "src/index.ts", mode: "100755", type: "blob" },
          { path: "current", mode: "120000", type: "blob" },
          {
            path: "vendor/module",
            mode: "160000",
            type: "commit",
            sha: "1111111111111111111111111111111111111111",
          },
          { path: "removed.txt", mode: "100644", type: "blob", sha: null },
        ],
      });

      expect(requestBody(requests, ({ url }) => url.endsWith("/git/refs"))).toEqual({
        ref: "refs/heads/reintersect/fix-command-streaming",
        sha: "commit-1",
      });
    }).pipe(Effect.provide(testLayer(pullRequest(), requests, { branchExists: false })));
  });

  it.effect("fast-forwards an existing branch", () => {
    const requests: Array<HttpClientRequest.HttpClientRequest> = [];

    return Effect.gen(function* () {
      const github = yield* GithubCoding;
      yield* github.publishBranch({
        ...publishOptions,
        publishedHeadSha: "previous-remote-head",
        commits: [
          attributedCommit({ message: "fix(agent): update publication", entries: [indexEntry] }),
        ],
      });

      expect(requestBody(requests, ({ url }) => url.endsWith("/git/trees"))).toMatchObject({
        base_tree: "previous-tree",
      });
      expect(requestBody(requests, ({ url }) => url.endsWith("/git/commits"))).toMatchObject({
        parents: ["previous-remote-head"],
      });
      expect(
        requestBody(
          requests,
          ({ method, url }) => method === "PATCH" && url.includes("/git/refs/heads/"),
        ),
      ).toEqual({ sha: "commit-1", force: false });
    }).pipe(Effect.provide(testLayer(pullRequest(), requests)));
  });

  it.effect("replays three unpublished commits as three remote commits in order", () => {
    const requests: Array<HttpClientRequest.HttpClientRequest> = [];
    const messages = [
      "feat(agent): add the parser",
      "test(agent): cover the parser",
      "docs(agent): describe the parser",
    ];

    return Effect.gen(function* () {
      const github = yield* GithubCoding;
      const sha = yield* github.publishBranch({
        ...publishOptions,
        publishedHeadSha: "previous-remote-head",
        commits: messages.map((message, index) =>
          attributedCommit({
            message,
            entries: [{ ...indexEntry, sha: `local-blob-${index + 1}` }],
          }),
        ),
      });
      const trees = requests.filter(isPost("POST", "/git/trees")).map(jsonBody);
      const commits = requests.filter(isPost("POST", "/git/commits")).map(jsonBody);
      const references = requests.filter(({ url }) => url.includes("/git/refs"));

      expect(sha).toBe("commit-3");
      expect(trees.map(({ base_tree }) => base_tree)).toEqual([
        "previous-tree",
        "tree-1",
        "tree-2",
      ]);
      expect(commits).toEqual([
        {
          message: messages[0],
          tree: "tree-1",
          parents: ["previous-remote-head"],
          author: DEFAULT_AUTHOR,
          committer: DEFAULT_COMMITTER,
        },
        {
          message: messages[1],
          tree: "tree-2",
          parents: ["commit-1"],
          author: DEFAULT_AUTHOR,
          committer: DEFAULT_COMMITTER,
        },
        {
          message: messages[2],
          tree: "tree-3",
          parents: ["commit-2"],
          author: DEFAULT_AUTHOR,
          committer: DEFAULT_COMMITTER,
        },
      ]);
      expect(references.map(({ method }) => method)).toEqual(["PATCH"]);
      expect(jsonBody(references[0] as HttpClientRequest.HttpClientRequest)).toEqual({
        sha: "commit-3",
        force: false,
      });
    }).pipe(Effect.provide(testLayer(pullRequest(), requests)));
  });

  it.effect("skips a commit whose tree matches the previous one", () => {
    const requests: Array<HttpClientRequest.HttpClientRequest> = [];

    return Effect.gen(function* () {
      const github = yield* GithubCoding;
      const sha = yield* github.publishBranch({
        ...publishOptions,
        publishedHeadSha: "previous-remote-head",
        commits: [
          attributedCommit({ message: "feat(agent): add the parser", entries: [indexEntry] }),
          attributedCommit({ message: "chore(agent): touch nothing", entries: [indexEntry] }),
          attributedCommit({ message: "test(agent): cover the parser", entries: [indexEntry] }),
        ],
      });
      const commits = requests.filter(isPost("POST", "/git/commits")).map(jsonBody);

      expect(sha).toBe("commit-2");
      expect(commits).toEqual([
        {
          message: "feat(agent): add the parser",
          tree: "tree-1",
          parents: ["previous-remote-head"],
          author: DEFAULT_AUTHOR,
          committer: DEFAULT_COMMITTER,
        },
        {
          message: "test(agent): cover the parser",
          tree: "tree-3",
          parents: ["commit-1"],
          author: DEFAULT_AUTHOR,
          committer: DEFAULT_COMMITTER,
        },
      ]);
      expect(
        requestBody(
          requests,
          ({ method, url }) => method === "PATCH" && url.includes("/git/refs/heads/"),
        ),
      ).toEqual({ sha: "commit-2", force: false });
    }).pipe(
      Effect.provide(
        testLayer(pullRequest(), requests, { treeShas: ["tree-1", "tree-1", "tree-3"] }),
      ),
    );
  });

  it.effect("keeps the published head when nothing new was committed", () => {
    const requests: Array<HttpClientRequest.HttpClientRequest> = [];

    return Effect.gen(function* () {
      const github = yield* GithubCoding;
      const sha = yield* github.publishBranch({
        ...publishOptions,
        publishedHeadSha: "previous-remote-head",
        commits: [],
      });

      expect(sha).toBe("previous-remote-head");
      expect(
        requests.some(({ method, url }) => method === "POST" && url.endsWith("/git/commits")),
      ).toBe(false);
      expect(requests.some(({ method }) => method === "PATCH")).toBe(false);
    }).pipe(Effect.provide(testLayer(pullRequest(), requests)));
  });

  it.effect("rejects an unpublished branch without any tree-changing commit", () => {
    const requests: Array<HttpClientRequest.HttpClientRequest> = [];

    return Effect.gen(function* () {
      const github = yield* GithubCoding;
      const error = yield* github
        .publishBranch({ ...publishOptions, publishedHeadSha: null, commits: [] })
        .pipe(Effect.flip);

      expect(error._tag).toBe("CodingCommitRejectedError");
      expect(requests.some(({ url }) => url.includes("/git/refs"))).toBe(false);
    }).pipe(Effect.provide(testLayer(pullRequest(), requests, { branchExists: false })));
  });

  it.effect("recovers an existing branch with the exact desired tree", () => {
    const requests: Array<HttpClientRequest.HttpClientRequest> = [];
    const tree = [{ path: "README.md", mode: "100644", type: "blob", sha: "base-blob" }];

    return Effect.gen(function* () {
      const github = yield* GithubCoding;
      const sha = yield* github.publishBranch({
        ...publishOptions,
        publishedHeadSha: null,
        commits: [
          attributedCommit({
            message: "fix(agent): recover publication",
            entries: [],
            authorDate: "2026-09-04T11:00:00+01:00",
            committerDate: "2026-09-04T11:00:01+01:00",
          }),
        ],
      });

      expect(sha).toBe("previous-remote-head");
      expect(
        requests.some(
          ({ method, url }) => (method === "POST" || method === "PATCH") && url.includes("/git/"),
        ),
      ).toBe(false);
    }).pipe(
      Effect.provide(
        testLayer(pullRequest(), requests, {
          baseTreeEntries: tree,
          publishedTreeEntries: tree,
          remoteCommit: {
            message: "fix(agent): recover publication",
            author: {
              name: "Reintersect User",
              email: "user@example.com",
              date: "2026-09-04T10:00:00Z",
            },
            committer: {
              name: "Reintersect Agent",
              email: "agent@reintersect.com",
              date: "2026-09-04T10:00:01Z",
            },
          },
        }),
      ),
    );
  });

  it.effect("rejects an existing branch with a conflicting tree without writes", () => {
    const requests: Array<HttpClientRequest.HttpClientRequest> = [];

    return Effect.gen(function* () {
      const github = yield* GithubCoding;
      const error = yield* github
        .publishBranch({
          ...publishOptions,
          publishedHeadSha: null,
          commits: [
            attributedCommit({ message: "fix(agent): reject conflicting recovery", entries: [] }),
          ],
        })
        .pipe(Effect.flip);

      expect(error).toMatchObject({
        _tag: "CodingGithubUnavailableError",
        operation: "reuse the existing branch for this task",
      });
      expect(
        requests.some(
          ({ method, url }) => (method === "POST" || method === "PATCH") && url.includes("/git/"),
        ),
      ).toBe(false);
    }).pipe(Effect.provide(testLayer(pullRequest(), requests)));
  });

  it.effect("recovers a configuration commit after its local checkpoint was lost", () => {
    const requests: Array<HttpClientRequest.HttpClientRequest> = [];
    const commit = attributedCommit({
      message:
        "chore(agent): configure workspace setup\n\nCo-authored-by: Retry User <retry@example.com>",
      entries: [],
    });

    return Effect.gen(function* () {
      const github = yield* GithubCoding;
      const sha = yield* github.publishBranch({
        ...publishOptions,
        publishedHeadSha: null,
        preserveExistingCommitAttribution: true,
        commits: [commit],
      });

      expect(sha).toBe("previous-remote-head");
      expect(
        requests.some(
          ({ method, url }) => (method === "POST" || method === "PATCH") && url.includes("/git/"),
        ),
      ).toBe(false);
    }).pipe(
      Effect.provide(
        testLayer(pullRequest(), requests, {
          baseTreeEntries: [{ path: "README.md", mode: "100644", type: "blob", sha: "base-blob" }],
          publishedTreeEntries: [
            { path: "README.md", mode: "100644", type: "blob", sha: "base-blob" },
          ],
          remoteCommit: {
            message:
              "chore(agent): configure workspace setup\n\nCo-authored-by: Original User <original@example.com>",
            parents: [{ sha: "base-sha" }],
          },
        }),
      ),
    );
  });

  it.effect("rejects a divergent branch before creating Git objects", () => {
    const requests: Array<HttpClientRequest.HttpClientRequest> = [];

    return Effect.gen(function* () {
      const github = yield* GithubCoding;
      const error = yield* github
        .publishBranch({
          ...publishOptions,
          publishedHeadSha: "previous-remote-head",
          commits: [
            attributedCommit({ message: "fix(agent): reject divergence", entries: [indexEntry] }),
          ],
        })
        .pipe(Effect.flip);

      expect(error).toMatchObject({
        _tag: "CodingGithubUnavailableError",
        operation: "update the branch for this task",
      });
      expect(
        requests.some(
          ({ method, url }) => (method === "POST" || method === "PATCH") && url.includes("/git/"),
        ),
      ).toBe(false);
    }).pipe(
      Effect.provide(
        testLayer(pullRequest(), requests, { remoteHeadSha: "unexpected-remote-head" }),
      ),
    );
  });
});

const readPullRequest = (
  fixture: PullRequestStatusFixture,
  requests: Array<HttpClientRequest.HttpClientRequest> = [],
) =>
  Effect.gen(function* () {
    const github = yield* GithubCoding;

    return yield* github.readPullRequest({
      orgId: "org-1",
      repositoryId: "123",
      pullRequestNumber: 42,
    });
  }).pipe(Effect.provide(testLayer(pullRequest(), requests, { pullRequestStatus: fixture })));

const failingCheckRun = {
  id: 9001,
  name: "build",
  status: "completed",
  conclusion: "failure",
  details_url: "https://github.com/acme/widget/runs/9001",
  output: { title: "Build failed", summary: "2 errors in src/index.ts" },
};

const reviewComment = (index: number) => ({
  id: index,
  body: `Comment ${index}`,
  path: "src/index.ts",
  line: index,
  user: { login: "octocat" },
  html_url: `https://github.com/acme/widget/pull/42#discussion_r${index}`,
  created_at: `2026-09-10T12:00:${String(index).padStart(2, "0")}Z`,
});

describe("readPullRequest", () => {
  it.effect("names the pull request author from the GitHub user", () =>
    readPullRequest({}).pipe(
      Effect.tap((status) =>
        Effect.sync(() => {
          expect(status.author).toStrictEqual({
            login: "octocat",
            name: "octocat",
            avatarUrl: "https://avatars.githubusercontent.com/u/4?v=4",
          });
        }),
      ),
    ),
  );

  it.effect("carries check-run summaries and annotations for failing checks", () => {
    const requests: Array<HttpClientRequest.HttpClientRequest> = [];

    return readPullRequest(
      {
        checkRuns: [failingCheckRun],
        statuses: [
          { context: "ci/legacy", state: "failure", target_url: "https://ci.example.com/1" },
        ],
        annotations: [
          {
            path: "src/index.ts",
            start_line: 10,
            end_line: 10,
            annotation_level: "failure",
            message: "a".repeat(ANNOTATION_MESSAGE_CHAR_LIMIT + 120),
          },
          {
            path: "src/index.ts",
            start_line: 20,
            end_line: 22,
            annotation_level: null,
            message: "Unused import",
          },
        ],
      },
      requests,
    ).pipe(
      Effect.tap((status) =>
        Effect.sync(() => {
          expect(status.checks.failing).toEqual([
            {
              name: "build",
              conclusion: "failure",
              detailsUrl: "https://github.com/acme/widget/runs/9001",
              summary: "Build failed: 2 errors in src/index.ts",
              annotations: [
                {
                  path: "src/index.ts",
                  startLine: 10,
                  endLine: 10,
                  level: "failure",
                  message: `${"a".repeat(ANNOTATION_MESSAGE_CHAR_LIMIT)}…`,
                },
                {
                  path: "src/index.ts",
                  startLine: 20,
                  endLine: 22,
                  level: "notice",
                  message: "Unused import",
                },
              ],
            },
            {
              name: "ci/legacy",
              conclusion: "failure",
              detailsUrl: "https://ci.example.com/1",
            },
          ]);
          expect(status.checks.failing[1]).not.toHaveProperty("annotations");
          expect(
            requests.filter(({ url }) => url.includes("/annotations")).map(({ url }) => url),
          ).toEqual([
            `https://api.github.com/repos/acme/widget/check-runs/9001/annotations?per_page=${ANNOTATION_LIMIT}`,
          ]);
        }),
      ),
    );
  });

  it.effect("clips review bodies and keeps only the latest review comments", () =>
    readPullRequest({
      reviews: [
        {
          user: { login: "octocat" },
          state: "CHANGES_REQUESTED",
          submitted_at: "2026-09-10T11:00:00Z",
          body: "b".repeat(BODY_CHAR_LIMIT + 200),
          html_url: "https://github.com/acme/widget/pull/42#pullrequestreview-7",
        },
      ],
      comments: globalThis.Array.from({ length: LATEST_REVIEW_COMMENT_LIMIT + 5 }, (_, index) =>
        reviewComment(index + 1),
      ),
    }).pipe(
      Effect.tap((status) =>
        Effect.sync(() => {
          expect(status.reviews.latest).toEqual([
            {
              author: "octocat",
              state: "CHANGES_REQUESTED",
              submittedAt: "2026-09-10T11:00:00Z",
              body: `${"b".repeat(BODY_CHAR_LIMIT)}…`,
              url: "https://github.com/acme/widget/pull/42#pullrequestreview-7",
            },
          ]);
          expect(status.reviewComments.count).toBe(LATEST_REVIEW_COMMENT_LIMIT + 5);
          expect(status.reviewComments.latest).toHaveLength(LATEST_REVIEW_COMMENT_LIMIT);
          expect(status.reviewComments.latest?.at(0)).toEqual({
            id: 6,
            author: "octocat",
            path: "src/index.ts",
            line: 6,
            body: "Comment 6",
            url: "https://github.com/acme/widget/pull/42#discussion_r6",
            createdAt: "2026-09-10T12:00:06Z",
          });
          expect(status.reviewComments.latest?.at(-1)?.id).toBe(LATEST_REVIEW_COMMENT_LIMIT + 5);
        }),
      ),
    ),
  );

  it.effect("returns no annotations when GitHub hides the annotations endpoint", () =>
    readPullRequest({ checkRuns: [failingCheckRun], annotationsMissing: true }).pipe(
      Effect.tap((status) =>
        Effect.sync(() => {
          expect(status.checks.failing).toEqual([
            {
              name: "build",
              conclusion: "failure",
              detailsUrl: "https://github.com/acme/widget/runs/9001",
              summary: "Build failed: 2 errors in src/index.ts",
              annotations: [],
            },
          ]);
        }),
      ),
    ),
  );
});

describe("sandboxCredential", () => {
  it.effect("mints a token narrowed to the sandbox permissions and open repositories", () => {
    const requests: Array<HttpClientRequest.HttpClientRequest> = [];

    return Effect.gen(function* () {
      const github = yield* GithubCoding;
      const credential = yield* github.sandboxCredential({
        orgId: "org-1",
        repositoryIds: ["123"],
      });

      expect(Option.getOrNull(credential)).toStrictEqual({
        accessToken: "ghs_sandbox",
        expiresAt: new Date("2026-09-12T13:00:00Z"),
      });
      expect(requestBody(requests, isPost("POST", "/access_tokens"))).toStrictEqual({
        permissions: SANDBOX_GITHUB_PERMISSIONS,
        repository_ids: [123],
      });
    }).pipe(Effect.provide(testLayer(pullRequest(), requests)));
  });

  it.effect("mints a read-only token while no repository is open", () => {
    const requests: Array<HttpClientRequest.HttpClientRequest> = [];

    return Effect.gen(function* () {
      const github = yield* GithubCoding;
      const credential = yield* github.sandboxCredential({ orgId: "org-1", repositoryIds: [] });

      expect(Option.isSome(credential)).toBe(true);
      expect(requestBody(requests, isPost("POST", "/access_tokens"))).toStrictEqual({
        permissions: SANDBOX_GITHUB_READ_PERMISSIONS,
      });
    }).pipe(Effect.provide(testLayer(pullRequest(), requests)));
  });

  it.effect("returns no credential when the workspace has no GitHub connection", () =>
    Effect.gen(function* () {
      const github = yield* GithubCoding;
      const credential = yield* github.sandboxCredential({
        orgId: "org-1",
        repositoryIds: ["123"],
      });

      expect(Option.isNone(credential)).toBe(true);
    }).pipe(Effect.provide(testLayer(pullRequest(), [], { integrationMissing: true }))),
  );

  it.effect("returns no credential when GitHub rejects the requested permissions", () => {
    const refreshFailures: Array<unknown> = [];

    return Effect.gen(function* () {
      const github = yield* GithubCoding;
      const credential = yield* github.sandboxCredential({
        orgId: "org-1",
        repositoryIds: ["123"],
      });

      expect(Option.isNone(credential)).toBe(true);
      expect(refreshFailures).toStrictEqual([]);
    }).pipe(Effect.provide(testLayer(pullRequest(), [], { mintStatus: 422, refreshFailures })));
  });

  it.effect("marks the connection as lost when GitHub refuses the workspace token", () => {
    const refreshFailures: Array<unknown> = [];

    return Effect.gen(function* () {
      const github = yield* GithubCoding;
      const credential = yield* github.sandboxCredential({
        orgId: "org-1",
        repositoryIds: ["123"],
      });

      expect(Option.isNone(credential)).toBe(true);
      expect(refreshFailures).toHaveLength(1);
      expect(refreshFailures[0]).toMatchObject({
        where: { organizationId: "org-1", provider: "Github", refreshFailedAt: null },
      });
    }).pipe(
      Effect.provide(testLayer(pullRequest(), [], { refreshRejectedWith: 401, refreshFailures })),
    );
  });

  it.effect("keeps quiet when GitHub is only having a bad day", () => {
    const refreshFailures: Array<unknown> = [];

    return Effect.gen(function* () {
      const github = yield* GithubCoding;
      const credential = yield* github.sandboxCredential({
        orgId: "org-1",
        repositoryIds: ["123"],
      });

      expect(Option.isNone(credential)).toBe(true);
      expect(refreshFailures).toStrictEqual([]);
    }).pipe(
      Effect.provide(testLayer(pullRequest(), [], { refreshRejectedWith: 503, refreshFailures })),
    );
  });
});

const listRepositoryRequests = (requests: ReadonlyArray<HttpClientRequest.HttpClientRequest>) =>
  requests.filter(({ url }) => url.includes("/installation/repositories"));

describe("listRepositories", () => {
  it.live("retries a transient GitHub failure and caches the fresh list", () => {
    const requests: Array<HttpClientRequest.HttpClientRequest> = [];

    return Effect.gen(function* () {
      const github = yield* GithubCoding;
      const repositories = yield* github.listRepositories("org-1");
      const cached = yield* github.cachedRepositories("org-1");

      expect(repositories).toStrictEqual([repository]);
      expect(listRepositoryRequests(requests)).toHaveLength(2);
      expect(Option.getOrNull(cached)).toStrictEqual([repository]);
    }).pipe(Effect.provide(testLayer(pullRequest(), requests, { listStatuses: [503] })));
  });

  it.live("gives up after three attempts and writes no cache", () => {
    const requests: Array<HttpClientRequest.HttpClientRequest> = [];

    return Effect.gen(function* () {
      const github = yield* GithubCoding;
      const error = yield* github.listRepositories("org-1").pipe(Effect.flip);
      const cached = yield* github.cachedRepositories("org-1");

      expect(error).toMatchObject({
        _tag: "CodingGithubUnavailableError",
        operation: "list the repositories it can access",
      });
      expect(error.code).toBeUndefined();
      expect(listRepositoryRequests(requests)).toHaveLength(3);
      expect(Option.isNone(cached)).toBe(true);
    }).pipe(Effect.provide(testLayer(pullRequest(), requests, { listStatuses: [503, 503, 503] })));
  });

  it.effect("never retries a rejected credential", () => {
    const requests: Array<HttpClientRequest.HttpClientRequest> = [];

    return Effect.gen(function* () {
      const github = yield* GithubCoding;
      const error = yield* github.listRepositories("org-1").pipe(Effect.flip);

      expect(error._tag).toBe("CodingGithubUnavailableError");
      expect(listRepositoryRequests(requests)).toHaveLength(1);
    }).pipe(Effect.provide(testLayer(pullRequest(), requests, { listStatuses: [401] })));
  });

  it.effect("names a workspace with no GitHub connection before calling GitHub", () => {
    const requests: Array<HttpClientRequest.HttpClientRequest> = [];

    return Effect.gen(function* () {
      const github = yield* GithubCoding;
      const error = yield* github.listRepositories("org-1").pipe(Effect.flip);

      expect(error).toMatchObject({
        _tag: "CodingGithubUnavailableError",
        code: "GITHUB_NOT_CONNECTED",
        message: "Connect GitHub to this workspace before working with repositories.",
      });
      expect(listRepositoryRequests(requests)).toHaveLength(0);
    }).pipe(Effect.provide(testLayer(pullRequest(), requests, { integrationMissing: true })));
  });

  it.effect("names a suspended GitHub connection before calling GitHub", () => {
    const requests: Array<HttpClientRequest.HttpClientRequest> = [];

    return Effect.gen(function* () {
      const github = yield* GithubCoding;
      const error = yield* github.listRepositories("org-1").pipe(Effect.flip);

      expect(error).toMatchObject({
        _tag: "CodingGithubUnavailableError",
        code: "GITHUB_NOT_CONNECTED",
        message: "This workspace's GitHub connection isn't active.",
      });
      expect(listRepositoryRequests(requests)).toHaveLength(0);
    }).pipe(Effect.provide(testLayer(pullRequest(), requests, { integrationStatus: "Suspended" })));
  });

  it.effect("reports a failed GitHub token refresh as a GitHub failure", () => {
    const refreshCalls: Array<Record<string, unknown>> = [];

    return Effect.gen(function* () {
      const github = yield* GithubCoding;
      const error = yield* github.listRepositories("org-1").pipe(Effect.flip);

      expect(error).toMatchObject({
        _tag: "CodingGithubUnavailableError",
        operation: "refresh this workspace's GitHub connection",
      });
      expect(error.code).toBeUndefined();
      expect(refreshCalls).toStrictEqual([{ orgId: "org-1", providers: ["Github"] }]);
    }).pipe(Effect.provide(testLayer(pullRequest(), [], { refreshFails: true, refreshCalls })));
  });

  it.effect("marks the connection as lost when the workspace refresh is refused", () => {
    const refreshFailures: Array<unknown> = [];

    return Effect.gen(function* () {
      const github = yield* GithubCoding;
      const error = yield* github.listRepositories("org-1").pipe(Effect.flip);

      expect(error).toMatchObject({
        _tag: "CodingGithubUnavailableError",
        code: "GITHUB_NOT_CONNECTED",
        operation: "refresh this workspace's GitHub connection",
        rejection: "unauthorized",
      });
      expect(refreshFailures).toHaveLength(1);
      expect(refreshFailures[0]).toMatchObject({
        where: { organizationId: "org-1", provider: "Github", refreshFailedAt: null },
      });
    }).pipe(
      Effect.provide(testLayer(pullRequest(), [], { refreshRefusedWith: 401, refreshFailures })),
    );
  });

  it.effect("keeps the connection when the refused refresh only found GitHub down", () => {
    const refreshFailures: Array<unknown> = [];

    return Effect.gen(function* () {
      const github = yield* GithubCoding;
      const error = yield* github.listRepositories("org-1").pipe(Effect.flip);

      expect(error).toMatchObject({
        _tag: "CodingGithubUnavailableError",
        operation: "refresh this workspace's GitHub connection",
        rejection: "unavailable",
      });
      expect(error.code).toBeUndefined();
      expect(refreshFailures).toStrictEqual([]);
    }).pipe(
      Effect.provide(testLayer(pullRequest(), [], { refreshRefusedWith: 503, refreshFailures })),
    );
  });
});

describe("push access", () => {
  const pushTargetFor = (branch: string) =>
    Effect.gen(function* () {
      const github = yield* GithubCoding;

      return yield* github.pushTarget({
        orgId: "org-1",
        repositoryId: "123",
        branch,
        handed: false,
        base: Option.none(),
      });
    });

  it.effect("rejects the default branch before checking rules or reading the branch", () => {
    const requests: Array<HttpClientRequest.HttpClientRequest> = [];

    return Effect.gen(function* () {
      const error = yield* pushTargetFor("main").pipe(Effect.flip);

      expect(error._tag).toBe("CodingProtectedBranchError");
      expect(requests.some(({ url }) => url.includes("/rules/branches/"))).toBe(false);
      expect(requests.some(({ url }) => url.includes("/git/ref/"))).toBe(false);
    }).pipe(Effect.provide(testLayer(pullRequest(), requests)));
  });

  it.effect("rejects a claimed branch that a ruleset protects", () =>
    Effect.gen(function* () {
      const error = yield* pushTargetFor("reintersect/fix-command-streaming").pipe(Effect.flip);

      expect(error._tag).toBe("CodingProtectedBranchError");
    }).pipe(
      Effect.provide(
        testLayer(pullRequest(), [], { protectedRules: [{ type: "non_fast_forward" }] }),
      ),
    ),
  );

  it.effect("reads GitHub's tip of the claimed branch", () =>
    Effect.gen(function* () {
      const target = yield* pushTargetFor("reintersect/fix-command-streaming");

      expect(target).toMatchObject({
        installationId: "installation-1",
        repository: { fullName: "acme/widget", defaultBranch: "main" },
      });
      expect(Option.getOrNull(target.remoteHead)).toBe("moved-remote-head");
    }).pipe(Effect.provide(testLayer(pullRequest(), [], { remoteHeadSha: "moved-remote-head" }))),
  );

  const initialTarget = Effect.gen(function* () {
    const github = yield* GithubCoding;

    return yield* github.initialPushTarget({ orgId: "org-1", repositoryId: "123" });
  });

  it.effect("reads an empty repository's default branch as absent for its first push", () =>
    Effect.gen(function* () {
      const target = yield* initialTarget;

      expect(target.repository.defaultBranch).toBe("main");
      expect(Option.isNone(target.remoteHead)).toBe(true);
    }).pipe(Effect.provide(testLayer(pullRequest(), [], { emptyRepository: true }))),
  );

  it.effect("reports the default branch tip once someone made the first push", () =>
    Effect.gen(function* () {
      const target = yield* initialTarget;

      expect(Option.getOrNull(target.remoteHead)).toBe("their-first-commit");
    }).pipe(Effect.provide(testLayer(pullRequest(), [], { emptyRepository: false }))),
  );

  it.effect("refuses the first push to a default branch a ruleset protects", () =>
    Effect.gen(function* () {
      const error = yield* initialTarget.pipe(Effect.flip);

      expect(error._tag).toBe("CodingProtectedBranchError");
    }).pipe(
      Effect.provide(
        testLayer(pullRequest(), [], {
          emptyRepository: true,
          protectedRules: [{ type: "pull_request" }],
        }),
      ),
    ),
  );

  it.effect("reports no tip when GitHub has no claimed branch yet", () =>
    Effect.gen(function* () {
      const target = yield* pushTargetFor("reintersect/fix-command-streaming");

      expect(Option.isNone(target.remoteHead)).toBe(true);
    }).pipe(Effect.provide(testLayer(pullRequest(), [], { branchExists: false }))),
  );

  it.effect("mints a single-repository contents token as the App", () => {
    const requests: Array<HttpClientRequest.HttpClientRequest> = [];

    return Effect.gen(function* () {
      const github = yield* GithubCoding;
      const credential = yield* github.pushCredential({
        installationId: "installation-1",
        repositoryId: "123",
        workflows: false,
      });
      const mint = requests.find(isPost("POST", "/app/installations/installation-1/access_tokens"));

      expect(Redacted.value(credential.token)).toBe("ghs_sandbox");
      expect(requestBody(requests, isPost("POST", "/access_tokens"))).toStrictEqual({
        permissions: { contents: "write" },
        repository_ids: [123],
      });
      expect(mint?.headers.authorization?.startsWith("Bearer ")).toBe(true);
      expect(mint?.headers.authorization).not.toBe("Bearer test-token");
    }).pipe(Effect.provide(testLayer(pullRequest(), requests)));
  });

  it.effect("adds the workflows permission only when the push needs it", () => {
    const requests: Array<HttpClientRequest.HttpClientRequest> = [];

    return Effect.gen(function* () {
      const github = yield* GithubCoding;

      yield* github.pushCredential({
        installationId: "installation-1",
        repositoryId: "123",
        workflows: true,
      });

      expect(requestBody(requests, isPost("POST", "/access_tokens"))).toStrictEqual({
        permissions: { contents: "write", workflows: "write" },
        repository_ids: [123],
      });
    }).pipe(Effect.provide(testLayer(pullRequest(), requests)));
  });

  it.effect("surfaces GitHub's reason when it won't issue the push credential", () =>
    Effect.gen(function* () {
      const github = yield* GithubCoding;
      const error = yield* github
        .pushCredential({ installationId: "installation-1", repositoryId: "123", workflows: true })
        .pipe(Effect.flip);

      expect(error).toMatchObject({
        _tag: "CodingGithubUnavailableError",
        operation: "issue a credential for this push",
        message:
          "GitHub couldn't issue a credential for this push. GitHub replied 422: GitHub rejected the permissions.",
      });
    }).pipe(Effect.provide(testLayer(pullRequest(), [], { mintStatus: 422 }))),
  );

  it.effect("mints a single-repository read-only token for fetching as the App", () => {
    const requests: Array<HttpClientRequest.HttpClientRequest> = [];

    return Effect.gen(function* () {
      const github = yield* GithubCoding;
      const credential = yield* github.readCredential({
        installationId: "installation-1",
        repositoryId: "123",
      });

      expect(Redacted.value(credential.token)).toBe("ghs_sandbox");
      expect(requestBody(requests, isPost("POST", "/access_tokens"))).toStrictEqual({
        permissions: { contents: "read" },
        repository_ids: [123],
      });
    }).pipe(Effect.provide(testLayer(pullRequest(), requests)));
  });

  it.effect("revokes the push credential with the credential itself", () => {
    const requests: Array<HttpClientRequest.HttpClientRequest> = [];

    return Effect.gen(function* () {
      const github = yield* GithubCoding;

      yield* github.revokeCredential(Redacted.make("ghs_push"));

      const revoke = requests.find(isPost("DELETE", "/installation/token"));

      expect(revoke?.url).toBe("https://api.github.com/installation/token");
      expect(revoke?.headers.authorization).toBe("Bearer ghs_push");
    }).pipe(Effect.provide(testLayer(pullRequest(), requests)));
  });
});

const handedPullRequest = (overrides: Record<string, unknown> = {}) =>
  pullRequest({
    node_id: "PR_node",
    head: {
      ref: "reintersect/fix-command-streaming",
      sha: "previous-remote-head",
      repo: { full_name: "acme/widget" },
    },
    ...overrides,
  });

describe("handed branches", () => {
  const handedBranchFor = (target: HandedBranchTarget) =>
    Effect.gen(function* () {
      const github = yield* GithubCoding;

      return yield* github.handedBranch({ orgId: "org-1", repositoryId: "123", target });
    });

  it.effect("continues an open pull request from this repository at its branch tip", () =>
    Effect.gen(function* () {
      const handed = yield* handedBranchFor({ _tag: "PullRequest", number: 42 });

      expect(handed.branch).toBe("reintersect/fix-command-streaming");
      expect(handed.tip).toBe("previous-remote-head");
      expect(Option.map(handed.pullRequest, ({ number }) => number)).toStrictEqual(Option.some(42));
    }).pipe(Effect.provide(testLayer(handedPullRequest()))),
  );

  it.effect("continues a named branch at GitHub's tip", () =>
    Effect.gen(function* () {
      const handed = yield* handedBranchFor({
        _tag: "Branch",
        branch: "reintersect/fix-command-streaming",
      });

      expect(handed.tip).toBe("moved-remote-head");
      expect(Option.isNone(handed.pullRequest)).toBe(true);
    }).pipe(Effect.provide(testLayer(pullRequest(), [], { remoteHeadSha: "moved-remote-head" }))),
  );

  it.effect("refuses a fork's pull request, a closed one, and the default branch", () =>
    Effect.gen(function* () {
      const fork = yield* handedBranchFor({ _tag: "PullRequest", number: 42 }).pipe(
        Effect.flip,
        Effect.provide(
          testLayer(
            handedPullRequest({
              head: { ref: "patch-1", sha: "fork-sha", repo: { full_name: "someone/widget" } },
            }),
          ),
        ),
      );
      const closed = yield* handedBranchFor({ _tag: "PullRequest", number: 42 }).pipe(
        Effect.flip,
        Effect.provide(testLayer(handedPullRequest({ state: "closed" }))),
      );
      const main = yield* handedBranchFor({ _tag: "Branch", branch: "main" }).pipe(
        Effect.flip,
        Effect.provide(testLayer(pullRequest())),
      );

      expect(fork).toMatchObject({
        _tag: "CodingBranchRejectedError",
        message: expect.stringContaining("fork"),
      });
      expect(closed).toMatchObject({ _tag: "CodingBranchRejectedError" });
      expect(main._tag).toBe("CodingProtectedBranchError");
    }),
  );

  it.effect("refuses a branch GitHub doesn't have", () =>
    Effect.gen(function* () {
      const error = yield* handedBranchFor({
        _tag: "Branch",
        branch: "reintersect/fix-command-streaming",
      }).pipe(Effect.flip);

      expect(error).toMatchObject({ _tag: "CodingBranchRejectedError" });
    }).pipe(Effect.provide(testLayer(pullRequest(), [], { branchExists: false }))),
  );
});

describe("pull request lifecycle", () => {
  it.effect("marks a draft ready through GraphQL with the pull request's node id", () => {
    const requests: Array<HttpClientRequest.HttpClientRequest> = [];

    return Effect.gen(function* () {
      const github = yield* GithubCoding;
      const ready = yield* github.markPullRequestReady({
        orgId: "org-1",
        repositoryId: "123",
        pullRequestNumber: 42,
      });

      expect(ready).toMatchObject({ number: 42, alreadyReady: false });
      expect(requestBody(requests, ({ url }) => url.endsWith("/graphql"))).toMatchObject({
        variables: { id: "PR_node" },
      });
    }).pipe(Effect.provide(testLayer(handedPullRequest(), requests)));
  });

  it.effect("leaves a pull request that is already ready alone", () => {
    const requests: Array<HttpClientRequest.HttpClientRequest> = [];

    return Effect.gen(function* () {
      const github = yield* GithubCoding;
      const ready = yield* github.markPullRequestReady({
        orgId: "org-1",
        repositoryId: "123",
        pullRequestNumber: 42,
      });

      expect(ready.alreadyReady).toBe(true);
      expect(requests.some(({ url }) => url.endsWith("/graphql"))).toBe(false);
    }).pipe(Effect.provide(testLayer(handedPullRequest({ draft: false }), requests)));
  });

  it.effect("surfaces GitHub's GraphQL error text", () =>
    Effect.gen(function* () {
      const github = yield* GithubCoding;
      const error = yield* github
        .markPullRequestReady({ orgId: "org-1", repositoryId: "123", pullRequestNumber: 42 })
        .pipe(Effect.flip);

      expect(error).toMatchObject({
        _tag: "CodingGithubUnavailableError",
        message: expect.stringContaining("Resource not accessible by integration"),
      });
    }).pipe(
      Effect.provide(
        testLayer(handedPullRequest(), [], {
          graphql: { data: null, errors: [{ message: "Resource not accessible by integration" }] },
        }),
      ),
    ),
  );

  it.effect("closes the pull request after leaving the person's reason as a comment", () => {
    const requests: Array<HttpClientRequest.HttpClientRequest> = [];

    return Effect.gen(function* () {
      const github = yield* GithubCoding;
      const closed = yield* github.closePullRequest({
        orgId: "org-1",
        repositoryId: "123",
        pullRequestNumber: 42,
        comment: Option.some("Superseded by #43."),
      });

      expect(closed).toMatchObject({ number: 42, state: "closed", alreadyClosed: false });
      expect(requestBody(requests, ({ url }) => url.endsWith("/issues/42/comments"))).toEqual({
        body: "Superseded by #43.",
      });
      expect(
        requestBody(requests, ({ method, url }) => method === "PATCH" && url.endsWith("/pulls/42")),
      ).toEqual({ state: "closed" });
    }).pipe(Effect.provide(testLayer(handedPullRequest(), requests)));
  });

  it.effect("doesn't touch a pull request that is already closed", () => {
    const requests: Array<HttpClientRequest.HttpClientRequest> = [];

    return Effect.gen(function* () {
      const github = yield* GithubCoding;
      const closed = yield* github.closePullRequest({
        orgId: "org-1",
        repositoryId: "123",
        pullRequestNumber: 42,
        comment: Option.some("No longer needed."),
      });

      expect(closed.alreadyClosed).toBe(true);
      expect(requests.some(({ method }) => method === "PATCH")).toBe(false);
      expect(requests.some(({ url }) => url.includes("/comments"))).toBe(false);
    }).pipe(Effect.provide(testLayer(handedPullRequest({ state: "closed" }), requests)));
  });
});

describe("submitting to a stacked base or someone else's pull request", () => {
  it.effect("opens the draft against the requested base", () => {
    const requests: Array<HttpClientRequest.HttpClientRequest> = [];

    return Effect.gen(function* () {
      const github = yield* GithubCoding;

      yield* github.submitDraftPullRequest({
        orgId: "org-1",
        repository,
        branch: "reintersect/fix-command-streaming",
        title: "Fix command streaming",
        body: "Keeps command output visible.",
        pullRequestNumber: null,
        publishedHeadSha: "previous-remote-head",
        base: "feature/parent",
      });

      expect(requestBody(requests, isPost("POST", "/pulls"))).toMatchObject({
        base: "feature/parent",
        draft: true,
      });
    }).pipe(Effect.provide(testLayer(pullRequest(), requests, { existingDrafts: [] })));
  });

  it.effect("keeps the title and body of a pull request a person opened", () => {
    const requests: Array<HttpClientRequest.HttpClientRequest> = [];

    return Effect.gen(function* () {
      const result = yield* submitStored(pullRequest({ user: { id: 4, login: "octocat" } }), {
        requests,
      });

      expect(result).toMatchObject({ number: 42, status: "updated" });
      expect(requests.some(isStoredPatch)).toBe(false);
    });
  });

  it.effect("retargets an existing pull request when a new base is passed", () => {
    const requests: Array<HttpClientRequest.HttpClientRequest> = [];

    return Effect.gen(function* () {
      const github = yield* GithubCoding;

      yield* github.submitDraftPullRequest({
        orgId: "org-1",
        repository,
        branch: "reintersect/fix-command-streaming",
        title: "Fix command streaming",
        body: "Keeps command output visible.",
        pullRequestNumber: 42,
        publishedHeadSha: "previous-remote-head",
        base: "feature/parent",
        updateContent: false,
      });

      expect(requestBody(requests, isStoredPatch)).toStrictEqual({ base: "feature/parent" });
    }).pipe(Effect.provide(testLayer(pullRequest(), requests)));
  });
});
