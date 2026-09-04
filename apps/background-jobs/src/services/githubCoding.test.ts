import type { GithubTreeEntry } from "./githubCodingGitData";
import { HttpBody, HttpClient, type HttpClientRequest, HttpClientResponse } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { WorkspaceIntegrations } from "@reintersect/effect/services";
import { ConfigProvider, type Context, Effect, Layer } from "effect";
import { GithubCoding } from "./githubCoding";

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
  user: { id: 515_151, login: "reintersect-dev[bot]" },
  head: { ref: "reintersect/fix-command-streaming" },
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

interface GithubResponseOptions {
  readonly branchExists?: boolean;
  readonly configurationPresent?: boolean;
  readonly existingDrafts?: ReadonlyArray<Record<string, unknown>>;
  readonly baseTreeEntries?: ReadonlyArray<Record<string, unknown>>;
  readonly occupiedConfigurationBranches?: ReadonlyArray<string>;
  readonly publishedTreeEntries?: ReadonlyArray<Record<string, unknown>>;
  readonly remoteHeadSha?: string;
  readonly remoteCommit?: Record<string, unknown>;
  readonly createdPullRequestUserId?: number;
  readonly protectedRules?: ReadonlyArray<{ readonly type: string }>;
  readonly treeShas?: ReadonlyArray<string>;
}

const isPost = (method: string, suffix: string) => (request: HttpClientRequest.HttpClientRequest) =>
  request.method === method && request.url.endsWith(suffix);

const githubResponse = (
  request: HttpClientRequest.HttpClientRequest,
  existingPullRequest: Record<string, unknown>,
  requests: ReadonlyArray<HttpClientRequest.HttpClientRequest>,
  options: GithubResponseOptions,
  // biome-ignore lint/complexity/noExcessiveCognitiveComplexity: one static test transport keeps request ordering explicit
) => {
  const requestCount = requests.length;
  if (request.url.endsWith("/apps/reintersect-dev")) {
    return jsonResponse(request, { id: 424_242, slug: "reintersect-dev" });
  }
  if (request.url.endsWith("/users/reintersect-dev%5Bbot%5D")) {
    return jsonResponse(request, { id: 515_151, login: "reintersect-dev[bot]" });
  }
  if (request.url.includes("/installation/repositories")) {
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

  const responsePullRequest =
    request.method === "POST" &&
    request.url.endsWith("/pulls") &&
    options.createdPullRequestUserId !== undefined
      ? {
          ...existingPullRequest,
          user: {
            id: options.createdPullRequestUserId,
            login: "different-app[bot]",
          },
        }
      : existingPullRequest;

  return jsonResponse(request, responsePullRequest);
};

const testLayer = (
  existingPullRequest: Record<string, unknown>,
  requests: Array<HttpClientRequest.HttpClientRequest> = [],
  options: GithubResponseOptions = {},
) => {
  const http = HttpClient.make((request: HttpClientRequest.HttpClientRequest) => {
    requests.push(request);

    return Effect.succeed(githubResponse(request, existingPullRequest, requests, options));
  });

  return GithubCoding.Default.pipe(
    Layer.provideMerge(
      Layer.mergeAll(
        Layer.succeed(HttpClient.HttpClient, http),
        Layer.succeed(PrismaService, {
          workspaceIntegration: {
            findUnique: () =>
              Effect.succeed({
                status: "Active",
                githubProviderSpecifics: {
                  installationId: "installation-1",
                  accessToken: "test-token",
                  expiresAt: null,
                  suspendedAt: null,
                  revokedAt: null,
                },
              }),
          },
        } as unknown as PrismaService),
        Layer.succeed(WorkspaceIntegrations, {
          ensureFreshForOrg: () => Effect.succeed([]),
        } as unknown as Context.Tag.Service<typeof WorkspaceIntegrations>),
      ),
    ),
    Layer.provide(
      Layer.setConfigProvider(
        ConfigProvider.fromMap(new Map([["GITHUB_APP_SLUG", "reintersect-dev"]])),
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

const submitExisting = (existing: Record<string, unknown>) =>
  Effect.gen(function* () {
    const github = yield* GithubCoding;

    return yield* github.submitDraftPullRequest({
      orgId: "org-1",
      repository,
      branch: "reintersect/fix-command-streaming",
      title: "Fix command streaming",
      body: "Keeps command output visible while a turn is running.",
      pullRequestNumber: 42,
    });
  }).pipe(Effect.provide(testLayer(existing)), Effect.flip);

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

  it.effect("rejects a non-draft stored pull request", () =>
    submitExisting(pullRequest({ draft: false })).pipe(
      Effect.tap((error) =>
        Effect.sync(() => {
          expect(error).toMatchObject({
            _tag: "CodingGithubUnavailableError",
            operation: "update the draft pull request",
          });
        }),
      ),
    ),
  );

  it.effect("rejects a stored pull request on another branch", () =>
    submitExisting(pullRequest({ head: { ref: "reintersect/another-task" } })).pipe(
      Effect.tap((error) =>
        Effect.sync(() => {
          expect(error).toMatchObject({
            _tag: "CodingGithubUnavailableError",
            operation: "update the draft pull request",
          });
        }),
      ),
    ),
  );

  it.effect("rejects a stored pull request targeting another base branch", () =>
    submitExisting(pullRequest({ base: { ref: "develop" } })).pipe(
      Effect.tap((error) =>
        Effect.sync(() => {
          expect(error).toMatchObject({
            _tag: "CodingGithubUnavailableError",
            operation: "update the draft pull request",
          });
        }),
      ),
    ),
  );

  it.effect("discovers and updates an existing exact draft pull request", () => {
    const requests: Array<HttpClientRequest.HttpClientRequest> = [];
    const existingDraft = pullRequest({
      head: {
        ref: "reintersect/fix-command-streaming",
        label: "acme:reintersect/fix-command-streaming",
      },
    });

    return Effect.gen(function* () {
      const github = yield* GithubCoding;
      const result = yield* github.submitDraftPullRequest({
        orgId: "org-1",
        repository,
        branch: "reintersect/fix-command-streaming",
        title: "Fix command streaming",
        body: "Updates the recovered draft.",
        pullRequestNumber: null,
      });

      expect(result.number).toBe(42);
      expect(result.created).toBe(false);
      expect(
        requests.some(({ method, url }) => method === "PATCH" && url.endsWith("/pulls/42")),
      ).toBe(true);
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
      });

      expect(result).toMatchObject({ number: 42, created: true });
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
