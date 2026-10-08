import type {
  CodingReviewCommit,
  CodingReviewFilePatch,
  CodingReviewFileSummary,
  CodingReviewReady,
  CodingReviewResponse,
} from "@reintersect/effect/codingReview";
import type { ReviewRequest, ReviewTransport, ReviewWatchListener } from "./types";

export type ReviewFixtureScenario =
  | "populated"
  | "loading"
  | "error"
  | "empty"
  | "asleep"
  | "asleepStored"
  | "noRepository"
  | "commitMissing"
  | "truncated"
  | "patchProblems";

export const REVIEW_FIXTURE_PATCHES: Readonly<Record<string, string>> = {
  "packages/effect/src/ai/adapters/claudeCode/index.ts":
    'diff --git a/packages/effect/src/ai/adapters/claudeCode/index.ts b/packages/effect/src/ai/adapters/claudeCode/index.ts\nindex c791e1a..76678ff 100644\n--- a/packages/effect/src/ai/adapters/claudeCode/index.ts\n+++ b/packages/effect/src/ai/adapters/claudeCode/index.ts\n@@ -1,9 +1,11 @@\n import type { ModelRequest } from "./types";\n import { Effect } from "effect";\n+import { claudeCodeProviderOptions } from "./providerOptions";\n \n export const toProviderRequest = (request: ModelRequest) =>\n   Effect.succeed({\n     model: request.modelId,\n-    reasoning: request.reasoning ?? "medium",\n+    reasoning: request.reasoning,\n     maxTokens: request.maxTokens,\n+    providerOptions: claudeCodeProviderOptions(request.effort),\n   });\n',
  "packages/effect/src/ai/adapters/claudeCode/providerOptions.ts":
    'diff --git a/packages/effect/src/ai/adapters/claudeCode/providerOptions.ts b/packages/effect/src/ai/adapters/claudeCode/providerOptions.ts\nnew file mode 100644\n--- /dev/null\n+++ b/packages/effect/src/ai/adapters/claudeCode/providerOptions.ts\n@@ -0,0 +1,5 @@\n+import type { ReasoningEffort } from "./types";\n+\n+export const claudeCodeProviderOptions = (effort: ReasoningEffort) => ({\n+  anthropic: { effort, thinking: { type: "adaptive" as const } },\n+});\n',
  "docs/packages/effect.mdx":
    "diff --git a/docs/packages/effect.mdx b/docs/packages/effect.mdx\nindex 0879ff4..ab56c1c 100644\n--- a/docs/packages/effect.mdx\n+++ b/docs/packages/effect.mdx\n@@ -4,4 +4,4 @@ Shared Effect services.\n \n ## Adapters\n \n-The Claude adapter maps requests.\n+The Claude adapter maps requests and carries provider options through compaction.\n@@ -40,3 +40,4 @@ Shared Effect services.\n ## Testing\n \n Run the package tests with vitest.\n+Compaction tests cover the live Claude request.\n",
  "packages/effect/src/ai/adapters/claudeCode/legacyHeaders.ts":
    'diff --git a/packages/effect/src/ai/adapters/claudeCode/legacyHeaders.ts b/packages/effect/src/ai/adapters/claudeCode/legacyHeaders.ts\ndeleted file mode 100644\n--- a/packages/effect/src/ai/adapters/claudeCode/legacyHeaders.ts\n+++ /dev/null\n@@ -1 +0,0 @@\n-export const LEGACY_HEADERS = { "x-legacy": "1" };\n',
};

interface FixtureFile {
  readonly path: string;
  readonly status: CodingReviewFileSummary["status"];
  readonly additions: number;
  readonly deletions: number;
}

const summary = ({ path, status, additions, deletions }: FixtureFile): CodingReviewFileSummary => ({
  path,
  previousPath: null,
  status,
  binary: false,
  additions,
  deletions,
  lines: additions + deletions + 4,
  bytes: REVIEW_FIXTURE_PATCHES[path]?.length ?? 0,
  hash: `hash-${path.length}`,
});

const SUMMARIES = [
  {
    path: "packages/effect/src/ai/adapters/claudeCode/index.ts",
    status: "modified",
    additions: 3,
    deletions: 1,
  },
  {
    path: "packages/effect/src/ai/adapters/claudeCode/providerOptions.ts",
    status: "added",
    additions: 5,
    deletions: 0,
  },
  { path: "docs/packages/effect.mdx", status: "modified", additions: 2, deletions: 1 },
  {
    path: "packages/effect/src/ai/adapters/claudeCode/legacyHeaders.ts",
    status: "deleted",
    additions: 0,
    deletions: 1,
  },
].map((file) => summary(file as FixtureFile));

export const REVIEW_FIXTURE_COMMITS: ReadonlyArray<CodingReviewCommit> = [
  {
    sha: "9f2c4e1a7b3d5c6e8f0a1b2c3d4e5f6a7b8c9d0e",
    shortSha: "9f2c4e1",
    subject: "fix(compaction): keep Claude provider options on the live request",
  },
  {
    sha: "1a2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a0b",
    shortSha: "1a2b3c4",
    subject: "refactor(effect): move provider options into their own module",
  },
];

const STORED_AGE_MS = 42 * 60_000;
const NOT_STORED_PATH = "docs/packages/effect.mdx";
const FAILED_PATH = "packages/effect/src/ai/adapters/claudeCode/legacyHeaders.ts";

export const reviewFixtureReady = (
  request: Pick<ReviewRequest, "scope" | "commit">,
  files: ReadonlyArray<CodingReviewFileSummary> = SUMMARIES,
): CodingReviewReady => ({
  _tag: "Ready",
  repositories: [
    { repositoryId: "925215866", fullName: "reintersect/reintersect", defaultBranch: "dev" },
  ],
  repositoryId: "925215866",
  scope: request.scope,
  commit: request.commit ?? null,
  head: "reintersect/claude-provider-options",
  base: "origin/dev",
  commits: REVIEW_FIXTURE_COMMITS,
  files,
  truncated: false,
  revision: "a".repeat(40),
});

const pending = () => new Promise<never>(() => undefined);

const respond = (
  scenario: ReviewFixtureScenario,
  request: ReviewRequest,
): Promise<CodingReviewResponse> => {
  if (scenario === "loading") return pending();
  if (scenario === "error") return Promise.reject(new Error("The review couldn't load"));
  if (scenario === "empty") return Promise.resolve(reviewFixtureReady(request, []));
  if (scenario === "asleep")
    return Promise.resolve({ _tag: "Unavailable", reason: "sandboxNotRunning" });
  if (scenario === "noRepository")
    return Promise.resolve({ _tag: "Unavailable", reason: "noRepository" });
  if (scenario === "commitMissing")
    return Promise.resolve({ _tag: "Unavailable", reason: "commitNotFound" });
  if (scenario === "truncated")
    return Promise.resolve({ ...reviewFixtureReady(request), truncated: true });
  if (scenario === "asleepStored") {
    return Promise.resolve({
      ...reviewFixtureReady(request),
      storedAt: Date.now() - STORED_AGE_MS,
    });
  }

  return Promise.resolve(reviewFixtureReady(request));
};

const answer = (scenario: ReviewFixtureScenario, path: string): CodingReviewFilePatch => {
  const patch = REVIEW_FIXTURE_PATCHES[path];
  const hash = SUMMARIES.find((file) => file.path === path)?.hash ?? null;

  if (patch === undefined) return { path, hash: null, patch: null, state: "missing" };
  if (scenario === "asleepStored" && path === NOT_STORED_PATH) {
    return { path, hash, patch: null, state: "notStored" };
  }
  if (scenario === "patchProblems" && path === NOT_STORED_PATH) {
    return { path, hash, patch: null, state: "tooLarge" };
  }
  if (scenario === "patchProblems" && path === FAILED_PATH) {
    return { path, hash: null, patch: null, state: "missing" };
  }

  return { path, hash, patch, state: "ready" };
};

export const fixtureReviewTransport = (
  scenario: ReviewFixtureScenario,
  watchers: Array<ReviewWatchListener> = [],
): ReviewTransport => ({
  review: (request) => respond(scenario, request),
  patches: ({ files }) =>
    Promise.resolve({ _tag: "Patches", files: files.map(({ path }) => answer(scenario, path)) }),
  wake: () => Promise.resolve(),
  watch: (_request, listener) => {
    watchers.push(listener);

    return () => {
      watchers.splice(watchers.indexOf(listener), 1);
    };
  },
});
