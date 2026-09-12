import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import {
  fileChangeSet,
  pullRequestPresentation,
  repositoryPublicationIsCurrent,
  resolveCommandCwd,
  resolveSandboxCwd,
  runtimeSandboxText,
  storedPullRequestState,
  visibleErrorMessage,
  visibleRuntimeText,
} from "./codingWorkspaceHelpers";

describe("coding workspace file changes", () => {
  it("classifies a new file and reports its additions", () => {
    const result = fileChangeSet(
      [
        "diff --git a/docs/agent.md b/docs/agent.md",
        "new file mode 100644",
        "index 0000000..ce01362",
        "--- /dev/null",
        "+++ b/docs/agent.md",
        "@@ -0,0 +1 @@",
        "+The agent is ready.",
        "\\ No newline at end of file",
        "",
      ].join("\n"),
    );

    expect(result).toStrictEqual({
      summary: "+1 -0",
      changes: [
        expect.objectContaining({
          path: "docs/agent.md",
          status: "created",
          additions: 1,
          deletions: 0,
          beforeHash: "0000000",
          afterHash: "ce01362",
          binary: false,
        }),
      ],
    });
  });

  it("preserves credential-shaped repository patches exactly", () => {
    const result = fileChangeSet(
      [
        "diff --git a/.env.example b/.env.example",
        "index 1111111..2222222 100644",
        "--- a/.env.example",
        "+++ b/.env.example",
        "@@ -1 +1 @@",
        "-API_KEY=old-secret",
        "+API_KEY=new-secret",
        "",
      ].join("\n"),
    );

    expect(result.summary).toBe("+1 -1");
    expect(result.changes[0]?.patch).toContain("API_KEY=old-secret");
    expect(result.changes[0]?.patch).toContain("API_KEY=new-secret");
  });

  it("aliases runtime paths without changing repository source or diff evidence", () => {
    expect(visibleRuntimeText("cwd=/vercel/sandbox/repositories/example")).toBe(
      "cwd=/reintersect/sandbox/repositories/example",
    );
    expect(runtimeSandboxText("cd /reintersect/sandbox/repositories/example")).toBe(
      "cd /vercel/sandbox/repositories/example",
    );

    const result = fileChangeSet(
      [
        "diff --git a/src/path.ts b/src/path.ts",
        "index 1111111..2222222 100644",
        "--- a/src/path.ts",
        "+++ b/src/path.ts",
        "@@ -1 +1 @@",
        '-export const root = "/reintersect/sandbox";',
        '+export const root = "/vercel/sandbox";',
        "",
      ].join("\n"),
    );

    expect(result.changes[0]?.patch).toContain('+export const root = "/vercel/sandbox";');
  });

  it("never returns binary patch bodies", () => {
    const result = fileChangeSet(
      [
        "diff --git a/image.png b/image.png",
        "index 1111111..2222222 100644",
        "GIT binary patch",
        "literal 32",
        "github_pat_1234567890abcdefghijklmnopqrstuvwxyz",
      ].join("\n"),
    );

    expect(result.changes[0]).toMatchObject({
      binary: true,
      patch: "diff --git a/image.png b/image.png\nBinary file changed.",
    });
  });

  it("redacts and bounds command-derived error messages", () => {
    const message = `${"x".repeat(4100)}\n/vercel/sandbox API_KEY=hook-secret`;
    const visible = visibleErrorMessage(message);

    expect(visible).not.toContain("hook-secret");
    expect(visible).not.toContain("/vercel/sandbox");
    expect(visible).toContain("/reintersect/sandbox");
    expect(visible).toHaveLength(4000);
    expect(visible).toContain("API_KEY=[Redacted]");
  });

  it("accepts only clean base state or the exact source head represented by any pull request", () => {
    const published = {
      status: "",
      sourceHeadSha: "source-head",
      baseSha: "base-head",
      publishedSourceHeadSha: "source-head",
      pullRequestNumber: 42,
      pullRequestState: "draft",
    };

    expect(repositoryPublicationIsCurrent(published)).toBe(true);
    expect(repositoryPublicationIsCurrent({ ...published, sourceHeadSha: "base-head" })).toBe(true);
    expect(repositoryPublicationIsCurrent({ ...published, pullRequestState: "closed" })).toBe(true);
    expect(repositoryPublicationIsCurrent({ ...published, status: " M src/index.ts" })).toBe(false);
    expect(repositoryPublicationIsCurrent({ ...published, sourceHeadSha: "new-head" })).toBe(false);
    expect(repositoryPublicationIsCurrent({ ...published, pullRequestNumber: null })).toBe(false);
  });
});

describe("pull request state storage", () => {
  it("stores a draft only while the pull request is open", () => {
    expect(storedPullRequestState({ draft: true, state: "open" })).toBe("draft");
    expect(storedPullRequestState({ draft: false, state: "open" })).toBe("open");
    expect(storedPullRequestState({ draft: true, state: "closed" })).toBe("closed");
    expect(storedPullRequestState({ draft: false, state: "merged" })).toBe("merged");
  });

  it("reads a stored state back into the draft flag and the lifecycle state", () => {
    expect(pullRequestPresentation("draft")).toStrictEqual({ draft: true, state: "open" });
    expect(pullRequestPresentation(null)).toStrictEqual({ draft: true, state: "open" });
    expect(pullRequestPresentation("open")).toStrictEqual({ draft: false, state: "open" });
    expect(pullRequestPresentation("closed")).toStrictEqual({ draft: false, state: "closed" });
    expect(pullRequestPresentation("merged")).toStrictEqual({ draft: false, state: "merged" });
  });
});

describe("resolveCommandCwd", () => {
  const localPath = "/vercel/sandbox/repositories/acme-widget";
  const resolve = (cwd: string | undefined) => Effect.runSync(resolveCommandCwd(localPath, cwd));
  const rejection = (cwd: string) =>
    Effect.runSync(resolveCommandCwd(localPath, cwd).pipe(Effect.flip));

  it("defaults to the repository root without a trailing dot segment", () => {
    expect(resolve(undefined)).toBe(localPath);
    expect(resolve(".")).toBe(localPath);
    expect(resolve("./")).toBe(localPath);
  });

  it("keeps repository-relative paths inside the checkout", () => {
    expect(resolve("apps/dashboard")).toBe(`${localPath}/apps/dashboard`);
    expect(resolve("./apps/dashboard/")).toBe(`${localPath}/apps/dashboard`);
    expect(rejection("../other")).toMatchObject({ code: "PATH_OUTSIDE_REPOSITORY" });
  });

  it("accepts the public and internal forms of the OpenRepository work directory", () => {
    expect(resolve("/reintersect/sandbox/repositories/acme-widget")).toBe(localPath);
    expect(resolve("/reintersect/sandbox/repositories/acme-widget/")).toBe(localPath);
    expect(resolve(`${localPath}/packages/core`)).toBe(`${localPath}/packages/core`);
    expect(resolve("/reintersect/sandbox/repositories/acme-widget/apps/web")).toBe(
      `${localPath}/apps/web`,
    );
  });

  it("accepts absolute sandbox directories outside the repository", () => {
    expect(resolve("/tmp/output")).toBe("/tmp/output");
    expect(resolve("/reintersect/sandbox/repositories/other")).toBe(
      "/vercel/sandbox/repositories/other",
    );
  });
});

describe("resolveSandboxCwd", () => {
  it("anchors relative working directories at the sandbox root", () => {
    expect(resolveSandboxCwd(undefined)).toBe("/vercel/sandbox");
    expect(resolveSandboxCwd("")).toBe("/vercel/sandbox");
    expect(resolveSandboxCwd(".")).toBe("/vercel/sandbox");
    expect(resolveSandboxCwd("./")).toBe("/vercel/sandbox");
    expect(resolveSandboxCwd("tmp/work")).toBe("/vercel/sandbox/tmp/work");
  });

  it("keeps absolute paths and maps the public sandbox prefix to the runtime one", () => {
    expect(resolveSandboxCwd("/tmp")).toBe("/tmp");
    expect(resolveSandboxCwd("/reintersect/sandbox/scratch/")).toBe("/vercel/sandbox/scratch");
  });
});
