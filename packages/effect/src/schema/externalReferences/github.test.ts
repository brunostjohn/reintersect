import { describe, expect, it } from "@effect/vitest";
import { Schema } from "effect";
import {
  GithubPullRequestReferenceDetails,
  GithubReferenceDetails,
  GithubReferenceTarget,
  githubFileLanguage,
  parseGithubReferenceUrl,
} from "./github";

describe("GitHub external reference recognition", () => {
  it.each([
    ["https://github.com/acme/widgets", { kind: "repository", identifier: "acme/widgets" }],
    [
      "https://github.com/acme/widgets/pull/42/files?utm_source=test#diff-abc",
      { kind: "pull_request", identifier: "acme/widgets#42", number: 42 },
    ],
    [
      "https://github.com/acme/widgets/issues/42",
      { kind: "issue", identifier: "acme/widgets#42", number: 42 },
    ],
    [
      "https://github.com/acme/widgets/blob/main/src/index.ts",
      {
        kind: "file",
        identifier: "acme/widgets:src/index.ts",
        ref: "main",
        path: "src/index.ts",
      },
    ],
    [
      "https://github.com/acme/widgets/blob/a1b2c3d4/packages/effect/src/schema/github.ts",
      {
        kind: "file",
        identifier: "acme/widgets:packages/effect/src/schema/github.ts",
        ref: "a1b2c3d4",
        path: "packages/effect/src/schema/github.ts",
      },
    ],
    [
      "https://github.com/acme/widgets/actions/workflows/ci.yml#L12",
      {
        kind: "workflow",
        identifier: "acme/widgets/actions/workflows/ci.yml",
        workflowId: "ci.yml",
      },
    ],
    [
      "https://github.com/acme/widgets/actions/workflows/_build.yml",
      {
        kind: "workflow",
        identifier: "acme/widgets/actions/workflows/_build.yml",
        workflowId: "_build.yml",
      },
    ],
    [
      "https://github.com/acme/widgets/actions/workflows/.foo.yml",
      {
        kind: "workflow",
        identifier: "acme/widgets/actions/workflows/.foo.yml",
        workflowId: ".foo.yml",
      },
    ],
    [
      "https://github.com/acme/widgets/actions/workflows/-build.yml",
      {
        kind: "workflow",
        identifier: "acme/widgets/actions/workflows/-build.yml",
        workflowId: "-build.yml",
      },
    ],
    [
      "https://github.com/acme/widgets/actions/runs/123/attempts/2",
      {
        kind: "run",
        identifier: "acme/widgets/actions/runs/123/attempts/2",
        runId: 123,
        attempt: 2,
      },
    ],
    [
      "https://github.com/acme/widgets/actions/runs/123/job/456",
      {
        kind: "job",
        identifier: "acme/widgets/actions/runs/123/job/456",
        runId: 123,
        jobId: 456,
      },
    ],
  ])("parses %s", (value, expected) => {
    const parsed = parseGithubReferenceUrl(value);

    expect(parsed).toMatchObject({
      provider: "github",
      owner: "acme",
      repo: "widgets",
      ...expected,
    });
    expect(parsed?.url).toBe(value.replace("?utm_source=test", ""));
    expect(Schema.is(GithubReferenceTarget)(parsed)).toBe(true);
  });

  it.each(["branch%3Acodex%2Ffix", "branch%3Arelease%2E1", "branch%3Apath%5Cname"])(
    "recognizes workflow links with encoded query filters: %s",
    (query) => {
      const url = "https://github.com/acme/widgets/actions/workflows/ci.yml";
      const parsed = parseGithubReferenceUrl(`${url}?query=${query}#section%2Fone`);

      expect(parsed).toMatchObject({ kind: "workflow", url: `${url}#section%2Fone` });
      expect(Schema.is(GithubReferenceTarget)(parsed)).toBe(true);
    },
  );

  it("keeps the hash on an issue link and on a file line range", () => {
    expect(
      parseGithubReferenceUrl("https://github.com/acme/widgets/issues/42#issuecomment-1"),
    ).toEqual({
      provider: "github",
      kind: "issue",
      owner: "acme",
      repo: "widgets",
      identifier: "acme/widgets#42",
      url: "https://github.com/acme/widgets/issues/42#issuecomment-1",
      number: 42,
    });

    const file = parseGithubReferenceUrl(
      "https://github.com/acme/widgets/blob/dev/src/deep/nested/file.svelte?plain=1#L10-L20",
    );

    expect(file).toMatchObject({
      kind: "file",
      ref: "dev",
      path: "src/deep/nested/file.svelte",
      identifier: "acme/widgets:src/deep/nested/file.svelte",
      url: "https://github.com/acme/widgets/blob/dev/src/deep/nested/file.svelte#L10-L20",
    });
    expect(Schema.is(GithubReferenceTarget)(file)).toBe(true);
  });

  it("reads only the first blob segment as the ref, so a slashed branch names another file", () => {
    expect(
      parseGithubReferenceUrl("https://github.com/acme/widgets/blob/release/1.2/src/index.ts"),
    ).toMatchObject({ kind: "file", ref: "release", path: "1.2/src/index.ts" });
  });

  it("treats pull request tabs as the same target while preserving the hash", () => {
    expect(
      parseGithubReferenceUrl("https://github.com/acme/widgets/pull/42/commits#event-1"),
    ).toEqual({
      provider: "github",
      kind: "pull_request",
      owner: "acme",
      repo: "widgets",
      identifier: "acme/widgets#42",
      url: "https://github.com/acme/widgets/pull/42/commits#event-1",
      number: 42,
    });
  });

  it.each([
    "http://github.com/acme/widgets",
    "https://github.com.evil/acme/widgets",
    "https://github.com:443/acme/widgets",
    "https://user@github.com/acme/widgets",
    "https://github.com/acme/widgets/%2e%2e/actions/runs/1",
    "https://github.com/acme/widgets/actions%2Fruns/1?query=branch%3Amain",
    "https://github.com/acme/widgets/actions%5Cruns/1?query=branch%3Amain",
    "https://github.com/acme/widgets/actions/runs/0",
    "https://github.com/acme/widgets/actions/runs/01",
    "https://github.com/acme/widgets/actions/runs/9007199254740992",
    "https://github.com/acme/widgets/actions/runs/1/attempts/0",
    "https://github.com/acme/widgets/actions/runs/1/job/0",
    "https://github.com/acme/widgets/pull/1/unknown",
    "https://github.com/acme/widgets/issues",
    "https://github.com/acme/widgets/issues/0",
    "https://github.com/acme/widgets/issues/01",
    "https://github.com/acme/widgets/issues/1/unknown",
    "https://github.com/acme/widgets/blob/main",
    "https://github.com/acme/widgets/blob/main/src/a%20b.ts",
    "https://github.com/acme/widgets/tree/main/src",
    "https://github.com/acme/widgets/actions/workflows/../ci.yml",
  ])("rejects unsafe or unsupported URL %s", (value) => {
    expect(parseGithubReferenceUrl(value)).toBeUndefined();
  });

  it("rejects a target whose URL and identity disagree", () => {
    const parsed = parseGithubReferenceUrl("https://github.com/acme/widgets/pull/42");

    expect(parsed).toBeDefined();
    expect(Schema.is(GithubReferenceTarget)({ ...parsed, number: 43 })).toBe(false);
    expect(
      Schema.is(GithubReferenceTarget)({ ...parsed, url: "https://github.com/acme/widgets" }),
    ).toBe(false);
    expect(Schema.is(GithubReferenceTarget)({ ...parsed, identifier: "acme/widgets#43" })).toBe(
      false,
    );
  });

  it("rejects an issue or file target whose URL and identity disagree", () => {
    const issue = parseGithubReferenceUrl("https://github.com/acme/widgets/issues/42");
    const file = parseGithubReferenceUrl("https://github.com/acme/widgets/blob/main/src/index.ts");

    expect(Schema.is(GithubReferenceTarget)({ ...issue, number: 43 })).toBe(false);
    expect(Schema.is(GithubReferenceTarget)({ ...file, ref: "dev" })).toBe(false);
    expect(Schema.is(GithubReferenceTarget)({ ...file, path: "src/other.ts" })).toBe(false);
  });

  it("decodes discriminated details for each reference kind", () => {
    expect(
      Schema.is(GithubReferenceDetails)({
        provider: "github",
        kind: "repository",
        identifier: "acme/widgets",
        url: "https://github.com/acme/widgets",
        owner: "acme",
        repo: "widgets",
        title: "widgets",
        description: null,
        private: false,
        defaultBranch: "main",
        language: "TypeScript",
        readmeExcerpt: "Widgets for teams",
        openPrCount: 2,
        pushedAt: "2026-09-20T00:00:00Z",
        updatedAt: "2026-09-21T00:00:00Z",
        archived: false,
      }),
    ).toBe(true);
    expect(
      Schema.is(GithubReferenceDetails)({
        provider: "github",
        kind: "issue",
        identifier: "acme/widgets#42",
        url: "https://github.com/acme/widgets/issues/42",
        owner: "acme",
        repo: "widgets",
        title: "Cap the window",
        description: null,
        number: 42,
        state: "closed",
        stateReason: "completed",
        author: "brunostjohn",
        createdAt: "2026-09-20T00:00:00Z",
        updatedAt: "2026-09-21T00:00:00Z",
        closedAt: "2026-09-21T00:00:00Z",
        commentCount: 3,
      }),
    ).toBe(true);
    expect(
      Schema.is(GithubReferenceDetails)({
        provider: "github",
        kind: "file",
        identifier: "acme/widgets:src/index.ts",
        url: "https://github.com/acme/widgets/blob/main/src/index.ts",
        owner: "acme",
        repo: "widgets",
        title: "index.ts",
        description: null,
        path: "src/index.ts",
        ref: "main",
        sha: "b".repeat(40),
        size: 1024,
        language: "TypeScript",
        htmlUrl: "https://github.com/acme/widgets/blob/main/src/index.ts",
      }),
    ).toBe(true);
    expect(
      Schema.is(GithubReferenceDetails)({
        provider: "github",
        kind: "job",
        identifier: "acme/widgets/actions/runs/123/job/456",
        url: "https://github.com/acme/widgets/actions/runs/123/job/456",
        owner: "acme",
        repo: "widgets",
        title: "test",
        description: null,
        runId: 123,
        jobId: 456,
        workflowName: "CI",
        runNumber: 50,
        status: "completed",
        conclusion: "success",
        startedAt: null,
        completedAt: "2026-09-21T00:00:00Z",
        durationMs: 1000,
        failedStep: null,
        steps: [],
      }),
    ).toBe(true);
  });
});

describe("GitHub file language table", () => {
  it.each([
    ["src/index.ts", "TypeScript"],
    ["packages/ui/Button.svelte", "Svelte"],
    ["README.md", "Markdown"],
    ["scripts/run.SH", "Shell"],
    ["Dockerfile", null],
    [".gitignore", null],
    ["src/unknown.qqq", null],
  ])("names %s", (path, language) => {
    expect(githubFileLanguage(path)).toBe(language);
  });
});

describe("GitHub checks navigation contract", () => {
  it("accepts only GitHub workflow run URLs or an absent destination", () => {
    const checks = { total: 31, failing: 0, running: 0 };
    const valid = Schema.is(GithubPullRequestReferenceDetails.fields.checks);

    expect(valid({ ...checks, runUrl: "https://github.com/acme/widgets/actions/runs/123" })).toBe(
      true,
    );
    expect(valid({ ...checks, runUrl: null })).toBe(true);
    expect(valid({ ...checks, runUrl: "https://attacker.example/run/123" })).toBe(false);
    expect(valid({ ...checks, runUrl: "https://github.com/acme/widgets/pull/123" })).toBe(false);
  });
});
