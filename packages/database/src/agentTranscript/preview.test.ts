import type {
  TranscriptItem,
  TranscriptItemPreview,
  TranscriptPart,
  TranscriptToolItemPreview,
} from "./types.ts";
import { describe, expect, it } from "vitest";
import {
  ASSISTANT_VARIANTS,
  createConnectionPart,
  HARNESS_PENDING_MULTI_SELECT_PART,
  multiChoicePart,
  pendingChoiceMessage,
  pendingConnectMessage,
} from "#agentFixtures/index";
import { foldAssistantTranscript } from "./fold.ts";
import { projectItemPreview } from "./preview.ts";

const PREVIEW_BYTE_CAP = 4096;

const parts = (...values: unknown[]) => values as TranscriptPart[];

const item = (part: unknown, fields: Partial<TranscriptItem> = {}): TranscriptItem => ({
  partIndex: 1,
  stepIndex: 0,
  segmentAnchor: 0,
  hidden: false,
  part: part as TranscriptPart,
  ...fields,
});

const preview = (part: unknown) => projectItemPreview(item(part));

const previewTool = (part: unknown) => preview(part) as TranscriptToolItemPreview;

const tool = (type: string, fields: Record<string, unknown>) => ({
  type: `tool-${type}`,
  toolCallId: `${type}-1`,
  state: "output-available",
  ...fields,
});

const SIGNATURE = { anthropic: { signature: "s".repeat(3000) } };

describe("reasoning previews", () => {
  const reasoning = (text: string, fields: Record<string, unknown> = {}) =>
    preview({ type: "reasoning", state: "done", text, ...fields });

  it("keeps only the heading line and flags the stripped body", () => {
    expect(
      reasoning("**Planning**\n\nFirst body.", {
        startedAt: 1000,
        finishedAt: 3000,
        providerMetadata: SIGNATURE,
      }),
    ).toStrictEqual({
      type: "reasoning",
      text: "**Planning**",
      state: "done",
      startedAt: 1000,
      finishedAt: 3000,
      headed: true,
      empty: false,
      hasDetail: true,
    });
  });

  it("has no detail for a heading on its own, even with encrypted provider metadata", () => {
    expect(reasoning("**Planning**", { providerMetadata: SIGNATURE })).toStrictEqual({
      type: "reasoning",
      text: "**Planning**",
      state: "done",
      headed: true,
      empty: false,
      hasDetail: false,
    });
  });

  it("keeps an unterminated streaming heading as written", () => {
    expect(reasoning("**Plann", { state: "streaming", startedAt: 1000 })).toStrictEqual({
      type: "reasoning",
      text: "**Plann",
      state: "streaming",
      startedAt: 1000,
      headed: true,
      empty: false,
      hasDetail: false,
    });
  });

  it("reads the heading from the first meaningful line", () => {
    expect(reasoning("\n  **Planning**  \nBody.")).toMatchObject({
      text: "**Planning**",
      headed: true,
      hasDetail: true,
    });
  });

  it("drops headingless prose to detail", () => {
    expect(reasoning("First thought.\nSecond thought.")).toStrictEqual({
      type: "reasoning",
      text: "",
      state: "done",
      headed: false,
      empty: false,
      hasDetail: true,
    });
  });

  it("marks an empty streaming thought as empty with nothing to expand", () => {
    expect(reasoning("", { state: "streaming" })).toStrictEqual({
      type: "reasoning",
      text: "",
      state: "streaming",
      headed: false,
      empty: true,
      hasDetail: false,
    });
  });
});

describe("hidden previews", () => {
  it("reduces a hidden item to its type", () => {
    expect(
      projectItemPreview(item({ type: "step-start", startedAt: 1000 }, { hidden: true })),
    ).toStrictEqual({ type: "step-start", hidden: true, hasDetail: true });
    expect(
      projectItemPreview(item(tool("CheckCommand", { output: { head: "x" } }), { hidden: true })),
    ).toStrictEqual({ type: "tool-CheckCommand", hidden: true, hasDetail: true });
  });

  it("previews the deduplicated display part", () => {
    const change = (path: string) => ({
      path,
      status: "modified",
      patch: `diff --git a/${path} b/${path}\n@@ -1 +1 @@\n-old\n+new`,
      binary: false,
      additions: 1,
      deletions: 1,
    });
    const edit = tool("EditFile", {
      output: { summary: "+2 -2", changes: [change("src/a.ts"), change("src/b.ts")] },
    });
    const [shown] = parts({ ...edit, output: { summary: "+2 -2", changes: [change("src/b.ts")] } });

    expect(projectItemPreview(item(edit, { displayPart: shown }))).toMatchObject({
      output: { changes: [{ path: "src/b.ts", hasHunks: true }] },
    });
  });
});

describe("coding tool previews", () => {
  it("keeps the command status line and drops its output", () => {
    const output = {
      commandId: "command-1",
      taskId: "task-1",
      command: "pnpm test",
      cwd: "/work",
      status: "completed",
      startedAt: "2026-01-01T00:00:00.000Z",
      finishedAt: "2026-01-01T00:00:05.000Z",
      exitCode: 0,
      totalBytes: 9000,
      totalLines: 200,
      head: "h".repeat(4000),
      tail: "t".repeat(4000),
      keyLines: ["FAIL src/a.test.ts"],
      omittedBytes: 100,
      omittedLines: 3,
      modelOutputTruncated: true,
    };

    expect(
      previewTool(
        tool("RunCommand", {
          input: { command: "pnpm test", cwd: "/work", timeoutSeconds: 60 },
          output,
          callProviderMetadata: SIGNATURE,
        }),
      ),
    ).toStrictEqual({
      type: "tool-RunCommand",
      toolCallId: "RunCommand-1",
      state: "output-available",
      input: { command: "pnpm test", cwd: "/work" },
      output: {
        commandId: "command-1",
        command: "pnpm test",
        cwd: "/work",
        status: "completed",
        startedAt: "2026-01-01T00:00:00.000Z",
        finishedAt: "2026-01-01T00:00:05.000Z",
        exitCode: 0,
        modelOutputTruncated: true,
      },
      hasDetail: true,
    });
  });

  it("keeps file change counts and whether a diff exists, but not the patch", () => {
    expect(
      previewTool(
        tool("EditFile", {
          input: { path: "/work/src/a.ts", edits: [{ oldText: "a", newText: "b" }] },
          output: {
            operation: "edit",
            summary: "+3 -1",
            changes: [
              {
                path: "src/a.ts",
                status: "modified",
                patch: "diff --git a/src/a.ts b/src/a.ts\n@@ -1 +1,3 @@\n-a\n+b",
                binary: false,
                additions: 3,
                deletions: 1,
                beforeHash: "before",
                afterHash: "after",
              },
              {
                path: "assets/logo.png",
                previousPath: "logo.png",
                status: "renamed",
                patch: "",
                binary: true,
                additions: 0,
                deletions: 0,
              },
            ],
          },
        }),
      ),
    ).toStrictEqual({
      type: "tool-EditFile",
      toolCallId: "EditFile-1",
      state: "output-available",
      input: { path: "/work/src/a.ts" },
      output: {
        operation: "edit",
        summary: "+3 -1",
        changes: [
          {
            path: "src/a.ts",
            status: "modified",
            binary: false,
            additions: 3,
            deletions: 1,
            hasHunks: true,
          },
          {
            path: "assets/logo.png",
            previousPath: "logo.png",
            status: "renamed",
            binary: true,
            additions: 0,
            deletions: 0,
            hasHunks: false,
          },
        ],
      },
      hasDetail: true,
    });
  });

  it("keeps the read path and size but not the file content", () => {
    expect(
      previewTool(
        tool("ReadFile", {
          input: { path: "src/a.ts", offset: 10 },
          output: {
            path: "src/a.ts",
            content: "c".repeat(9000),
            hash: "h",
            totalLines: 20,
            truncated: false,
          },
        }),
      ),
    ).toMatchObject({
      input: { path: "src/a.ts" },
      output: { path: "src/a.ts", totalLines: 20, truncated: false },
      hasDetail: true,
    });
  });

  it("keeps the repository setup steps without their output", () => {
    const result = previewTool(
      tool("OpenRepository", {
        input: { repository: "acme/web" },
        output: {
          repositoryId: "repo-1",
          fullName: "acme/web",
          defaultBranch: "main",
          branch: "agent/fix",
          workDir: "/reintersect/sandbox/repositories/acme-web",
          cacheBypassed: false,
          cache: [{ cacheName: "pnpm", state: "restored" }],
          setup: {
            taskId: "task-1",
            state: "completed",
            durationMilliseconds: 4200,
            steps: [{ command: "pnpm install", output: "o".repeat(5000), state: "completed" }],
            warnings: ["Node 20 is deprecated"],
          },
        },
      }),
    );

    expect(result).toMatchObject({
      input: {},
      output: {
        repositoryId: "repo-1",
        fullName: "acme/web",
        branch: "agent/fix",
        setup: {
          taskId: "task-1",
          state: "completed",
          durationMilliseconds: 4200,
          steps: [{ command: "pnpm install", state: "completed" }],
          warnings: ["Node 20 is deprecated"],
        },
      },
      hasDetail: true,
    });
    expect(JSON.stringify(result)).not.toContain("ooo");
  });

  it("keeps what the commit and pull request labels read", () => {
    expect(
      previewTool(
        tool("CommitChanges", {
          output: {
            repository: "acme/web",
            sha: "0123456789abcdef",
            message: "fix: keep the anchor",
            filesChanged: 2,
            files: [{ path: "a.ts", status: "modified", additions: 1, deletions: 1 }],
          },
        }),
      ),
    ).toMatchObject({
      output: { repository: "acme/web", sha: "0123456789abcdef", message: "fix: keep the anchor" },
    });
    expect(
      previewTool(
        tool("SubmitWorkspaceConfigurationPullRequest", {
          output: {
            status: "updated",
            repository: "acme/web",
            changes: { summary: "+1", changes: [] },
            pullRequest: {
              repository: "acme/web",
              number: 12,
              title: "Configure Reintersect",
              url: "https://github.com/acme/web/pull/12",
              draft: false,
              state: "open",
              branch: "config",
              author: { login: "bot", name: "Bot" },
              status: "updated",
            },
          },
        }),
      ).output,
    ).toStrictEqual({
      status: "updated",
      repository: "acme/web",
      pullRequest: {
        repository: "acme/web",
        number: 12,
        title: "Configure Reintersect",
        url: "https://github.com/acme/web/pull/12",
        draft: false,
        state: "open",
        branch: "config",
        status: "updated",
        author: { name: "Bot" },
      },
    });
  });

  it("keeps everything the commit card shows and caps a large commit's files within 4KB", () => {
    const files = Array.from({ length: 50 }, (_unused, index) => ({
      path: `apps/dashboard/src/lib/components/teams/postView/agentRuns/runActivity${index}.svelte.ts`,
      status: index % 7 === 0 ? "created" : "modified",
      additions: 40 + index,
      deletions: index,
      binary: false,
    }));
    const commit = tool("CommitChanges", {
      input: { message: "feat: rebuild the run cards" },
      output: {
        repository: "reintersect/reintersect",
        sha: "0123456789abcdef0123456789abcdef01234567",
        message: `feat: rebuild the run cards\n\n${"Explains the change. ".repeat(40)}`,
        author: {
          name: "Ada Lovelace",
          email: "ada@example.com",
          login: "ada",
          avatarUrl: "https://avatars.githubusercontent.com/u/1?v=4",
        },
        committedAt: "2026-10-01T09:30:00.000Z",
        filesChanged: 120,
        additions: 4200,
        deletions: 900,
        files,
        filesTruncated: true,
        hookOutput: "h".repeat(4000),
        hookOutputTruncated: false,
      },
    });
    const result = previewTool(commit);
    const output = result.output as { files: unknown[]; message: string };

    expect(JSON.stringify(result).length).toBeLessThanOrEqual(PREVIEW_BYTE_CAP);
    expect(result).toMatchObject({
      output: {
        repository: "reintersect/reintersect",
        sha: "0123456789abcdef0123456789abcdef01234567",
        author: {
          name: "Ada Lovelace",
          avatarUrl: "https://avatars.githubusercontent.com/u/1?v=4",
        },
        committedAt: "2026-10-01T09:30:00.000Z",
        filesChanged: 120,
        additions: 4200,
        deletions: 900,
        filesTruncated: true,
      },
      hasDetail: true,
    });
    expect(output.message.startsWith("feat: rebuild the run cards")).toBe(true);
    expect(output.files).toStrictEqual(files.slice(0, 12));
    expect(JSON.stringify(result)).not.toContain("ada@example.com");
    expect(JSON.stringify(result)).not.toContain("hhh");
  });

  it("flags a commit's file list as truncated once the preview cuts it", () => {
    const files = Array.from({ length: 13 }, (_unused, index) => ({
      path: `src/file${index}.ts`,
      status: "modified",
      additions: 1,
      deletions: 0,
      binary: false,
    }));
    const commit = (fileList: typeof files) =>
      previewTool(
        tool("CommitChanges", {
          output: {
            repository: "acme/web",
            sha: "0123456789abcdef",
            message: "fix: keep the anchor",
            author: { name: "Ada", email: "ada@example.com" },
            committedAt: "2026-10-01T09:30:00.000Z",
            filesChanged: fileList.length,
            additions: fileList.length,
            deletions: 0,
            files: fileList,
            filesTruncated: false,
          },
        }),
      ).output;

    expect(commit(files)).toMatchObject({ files: files.slice(0, 12), filesTruncated: true });
    expect(commit(files.slice(0, 12))).toMatchObject({
      files: files.slice(0, 12),
      filesTruncated: false,
    });
  });

  it("keeps what the pull request card shows, author included", () => {
    expect(
      previewTool(
        tool("SubmitDraftPullRequest", {
          output: {
            repository: "acme/web",
            number: 12,
            title: "Fix the anchor",
            url: "https://github.com/acme/web/pull/12",
            draft: true,
            state: "open",
            branch: "agent/fix",
            author: { login: "ada", name: "Ada", avatarUrl: "https://avatars.example/ada" },
            status: "created",
            workspaceConfigurationOffer: { repositoryId: "repo-1", path: "reintersect.toml" },
          },
        }),
      ).output,
    ).toStrictEqual({
      repository: "acme/web",
      number: 12,
      title: "Fix the anchor",
      url: "https://github.com/acme/web/pull/12",
      draft: true,
      state: "open",
      branch: "agent/fix",
      author: { name: "Ada", avatarUrl: "https://avatars.example/ada" },
      status: "created",
    });
  });

  it("keeps the first ten failing check names the status card lists", () => {
    const failing = Array.from({ length: 14 }, (_unused, index) => ({
      name: `ci / shard ${index}`,
      conclusion: "failure",
      detailsUrl: `https://github.com/acme/web/actions/runs/${index}`,
      summary: "s".repeat(500),
      annotations: [{ path: "a.ts", startLine: 1, endLine: 1, level: "failure", message: "x" }],
    }));
    const result = previewTool(
      tool("CheckPullRequest", {
        output: {
          repository: "acme/web",
          number: 12,
          title: "Fix",
          url: "https://github.com/acme/web/pull/12",
          state: "open",
          draft: false,
          branch: "fix",
          headSha: "abc",
          localHeadPublished: false,
          ownPullRequest: true,
          checks: { available: true, total: 20, success: 6, failure: 14, pending: 0, failing },
          reviews: { approved: 0, changesRequested: 1, commented: 0, latest: [] },
          reviewComments: { count: 0, truncated: false },
          updatedAt: "2026-01-01T00:00:00.000Z",
        },
      }),
    );

    expect(JSON.stringify(result).length).toBeLessThanOrEqual(PREVIEW_BYTE_CAP);
    expect(result.output).toMatchObject({
      localHeadPublished: false,
      checks: { total: 20, failure: 14 },
    });
    expect((result.output as { checks: { failing: unknown[] } }).checks.failing).toStrictEqual(
      failing.slice(0, 10).map(({ name, conclusion }) => ({ name, conclusion })),
    );
  });

  it("keeps the check counts and failing checks the pull request status card describes", () => {
    const result = previewTool(
      tool("CheckPullRequest", {
        output: {
          repository: "acme/web",
          number: 12,
          title: "Fix",
          url: "https://github.com/acme/web/pull/12",
          state: "open",
          draft: true,
          branch: "fix",
          headSha: "abc",
          localHeadPublished: true,
          ownPullRequest: true,
          checks: {
            available: true,
            total: 3,
            success: 1,
            failure: 1,
            pending: 1,
            failing: [{ name: "ci", conclusion: "failure", summary: "s".repeat(2000) }],
          },
          reviews: { approved: 1, changesRequested: 0, commented: 2, latest: [] },
          reviewComments: { count: 0, truncated: false },
          updatedAt: "2026-01-01T00:00:00.000Z",
        },
      }),
    );

    expect(result).toMatchObject({
      output: {
        number: 12,
        url: "https://github.com/acme/web/pull/12",
        localHeadPublished: true,
        checks: {
          available: true,
          total: 3,
          success: 1,
          failure: 1,
          pending: 1,
          failing: [{ name: "ci", conclusion: "failure" }],
        },
        reviews: { approved: 1, changesRequested: 0, commented: 2 },
      },
    });
    expect(JSON.stringify(result)).not.toContain("sss");
  });

  it("rewrites a structured tool error to the code, message and path the label parses", () => {
    const result = previewTool(
      tool("ReadFile", {
        state: "output-error",
        input: { path: "missing.ts" },
        errorText: `Tool failed: ${JSON.stringify({
          error: {
            code: "PATH_NOT_FOUND",
            message: "No file at missing.ts.",
            path: "/work/missing.ts",
            similarPaths: ["src/missing.ts"],
            context: "c".repeat(3000),
          },
        })}`,
      }),
    );

    expect(result).toMatchObject({ state: "output-error", hasDetail: true });
    expect(JSON.parse(result.errorText ?? "")).toStrictEqual({
      error: {
        code: "PATH_NOT_FOUND",
        message: "No file at missing.ts.",
        path: "/work/missing.ts",
      },
    });
  });

  it("truncates an unstructured error", () => {
    const result = previewTool(
      tool("RunCommand", { state: "output-error", errorText: `timed out ${"x".repeat(2000)}` }),
    );
    const errorText = result.errorText ?? "";

    expect(errorText).toHaveLength(512);
    expect(errorText.startsWith("timed out")).toBe(true);
    expect(errorText.endsWith("…")).toBe(true);
  });

  it("keeps browser label inputs and reduces lists to their length", () => {
    expect(
      previewTool(
        tool("BrowserFillForm", {
          input: {
            fields: [
              { element: "Email", ref: "e1", type: "textbox", value: "a@b.c" },
              { element: "Name", ref: "e2", type: "textbox", value: "Ada" },
            ],
          },
          output: { url: "http://127.0.0.1:5173/", snapshot: "s".repeat(6000) },
        }),
      ),
    ).toMatchObject({ input: { fields: [{}, {}] }, output: {}, hasDetail: true });
    expect(
      previewTool(
        tool("BrowserTabs", {
          input: { action: "list" },
          output: { tabs: [{ index: 0, url: "http://a", title: "A", current: true }] },
        }),
      ),
    ).toMatchObject({ input: { action: "list" }, output: { tabs: [{}] } });
    expect(
      previewTool(
        tool("BrowserNavigate", {
          input: { url: "http://127.0.0.1:5173/settings" },
          output: { url: "http://127.0.0.1:5173/settings", title: "Settings", snapshot: "x" },
        }),
      ),
    ).toMatchObject({
      input: { url: "http://127.0.0.1:5173/settings" },
      output: { url: "http://127.0.0.1:5173/settings" },
    });
  });
});

describe("connector and client tool previews", () => {
  it("keeps the called slugs, search queries and hostname-deduped web sources", () => {
    const result = previewTool(
      tool("ExecuteConnectorTools", {
        input: {
          tools: [
            { tool_slug: "COMPOSIO_SEARCH_WEB", arguments: { query: "anthropic valuation" } },
            { tool_slug: "LINEAR_LIST_ISSUES", arguments: { team: "web", limit: 20 } },
            { tool_slug: "COMPOSIO_SEARCH_NEWS", arguments: { query: "ai sdk" } },
          ],
          thought: "Fan out",
          sync_response_to_workbench: false,
        },
        output: {
          successful: true,
          error: null,
          data: {
            results: [
              {
                tool_slug: "COMPOSIO_SEARCH_WEB",
                index: 0,
                error: null,
                response: {
                  successful: true,
                  data: {
                    answer: "a".repeat(3000),
                    citations: [
                      { id: "0", url: "https://a.com/one", title: "One" },
                      { id: "1", url: "https://a.com/two", title: "Two" },
                      { id: "2", url: "https://b.com/x", publishedDate: "2026-01-01" },
                      { id: "3", url: "not a url" },
                    ],
                  },
                },
              },
              {
                tool_slug: "LINEAR_LIST_ISSUES",
                index: 1,
                error: null,
                response: { data: { results: [{ url: "https://linear.app/i/1", title: "Bug" }] } },
              },
              {
                tool_slug: "COMPOSIO_SEARCH_NEWS",
                index: 2,
                error: null,
                response: {
                  data: {
                    news_results: [
                      { link: "https://c.com/news", title: "News", published_at: "2026-02-02" },
                    ],
                  },
                },
              },
            ],
            total_count: 3,
            success_count: 3,
            error_count: 0,
          },
        },
      }),
    );

    expect(result).toStrictEqual({
      type: "tool-ExecuteConnectorTools",
      toolCallId: "ExecuteConnectorTools-1",
      state: "output-available",
      input: {
        tools: [
          { tool_slug: "COMPOSIO_SEARCH_WEB", arguments: { query: "anthropic valuation" } },
          { tool_slug: "LINEAR_LIST_ISSUES" },
          { tool_slug: "COMPOSIO_SEARCH_NEWS", arguments: { query: "ai sdk" } },
        ],
      },
      output: {
        data: {
          results: [
            {
              index: 0,
              response: {
                data: {
                  citations: [
                    { url: "https://a.com/one", title: "One" },
                    { url: "https://b.com/x", publishedDate: "2026-01-01" },
                  ],
                },
              },
            },
            { index: 1 },
            {
              index: 2,
              response: {
                data: {
                  citations: [
                    { url: "https://c.com/news", title: "News", publishedDate: "2026-02-02" },
                  ],
                },
              },
            },
          ],
        },
      },
      hasDetail: true,
    });
  });

  it("keeps a long cited source url whole so its link still opens", () => {
    const url = `https://example.com/search?q=${"a".repeat(1500)}`;
    const result = previewTool(
      tool("ExecuteConnectorTools", {
        input: {
          tools: [{ tool_slug: "COMPOSIO_SEARCH_WEB", arguments: { query: "long links" } }],
        },
        output: {
          successful: true,
          data: {
            results: [
              {
                index: 0,
                response: {
                  data: {
                    citations: [
                      { url, title: "Long" },
                      { url: `https://too-long.com/${"b".repeat(2100)}`, title: "Too long" },
                    ],
                  },
                },
              },
            ],
          },
        },
      }),
    );

    expect(result.output).toStrictEqual({
      data: {
        results: [{ index: 0, response: { data: { citations: [{ url, title: "Long" }] } } }],
      },
    });
  });

  it("keeps the whole question set while the choice is pending", () => {
    const [, , pending] = pendingChoiceMessage().parts;

    expect(previewTool(pending)).toStrictEqual({ ...pending, hasDetail: false });
  });

  it("keeps a long pending question set untruncated so answers echo each title exactly", () => {
    const long = (label: string) => `${label} ${"x".repeat(1000)}`;
    const part = {
      type: "tool-multiChoice",
      toolCallId: "choice-long",
      state: "input-available",
      input: {
        questions: [
          {
            title: long("Which rollout?"),
            subtitle: long("Context"),
            replies: [
              { reply: long("Ship"), replySubtitle: long("Now"), recommended: true },
              { reply: long("Wait"), replySubtitle: long("Later") },
            ],
          },
        ],
      },
    };

    expect(previewTool(part)).toStrictEqual({ ...part, hasDetail: false });
    expect(previewTool({ ...part, output: { answers: [] } }).input).toStrictEqual({
      questions: [{}],
    });
  });

  it("keeps whether a pending question takes several replies", () => {
    const projected = previewTool(HARNESS_PENDING_MULTI_SELECT_PART);

    expect(projected).toStrictEqual({ ...HARNESS_PENDING_MULTI_SELECT_PART, hasDetail: false });
    expect(
      (projected.input as { questions: { multiSelect?: boolean }[] }).questions.map(
        ({ multiSelect }) => multiSelect,
      ),
    ).toStrictEqual([undefined, true]);
  });

  it("keeps the question count and drops the answers once answered", () => {
    expect(
      previewTool(
        multiChoicePart({
          state: "output-available",
          questionCount: 2,
          answers: ["reply", "userTyped"],
          ordinal: 1,
        }),
      ),
    ).toStrictEqual({
      type: "tool-multiChoice",
      toolCallId: "ltksmc1",
      state: "output-available",
      input: { questions: [{}, {}] },
      output: {},
      hasDetail: true,
    });
  });

  it("keeps a connection request whole", () => {
    const part = createConnectionPart({
      state: "output-available",
      toolkitSlug: "gmail",
      outcome: "failed",
      ordinal: 1,
    });

    expect(previewTool({ ...part, callProviderMetadata: SIGNATURE })).toStrictEqual({
      ...part,
      hasDetail: false,
    });
  });

  it("keeps todo titles and statuses", () => {
    expect(
      previewTool(
        tool("MarkTodoDone", {
          input: { id: "todo-1" },
          output: {
            todos: [{ id: "todo-1", title: "Measure", status: "completed" }],
            note: "n".repeat(600),
          },
        }),
      ),
    ).toStrictEqual({
      type: "tool-MarkTodoDone",
      toolCallId: "MarkTodoDone-1",
      state: "output-available",
      input: { id: "todo-1" },
      output: { todos: [{ id: "todo-1", title: "Measure", status: "completed" }] },
      hasDetail: true,
    });
  });

  it("keeps the asset range and drops the extracted text", () => {
    expect(
      previewTool(
        tool("ViewAsset", {
          input: { assetId: "asset-1", page: 2, pageEnd: 3 },
          output: {
            assetId: "asset-1",
            fileName: "report.pdf",
            mediaCategory: "document",
            fileSize: 1000,
            delivery: "text",
            text: "t".repeat(9000),
            pageCount: 12,
            range: { kind: "page", from: 2, to: 3 },
            url: "https://app/assets/1",
          },
        }),
      ),
    ).toMatchObject({
      input: { assetId: "asset-1" },
      output: {
        fileName: "report.pdf",
        delivery: "text",
        pageCount: 12,
        range: { kind: "page", from: 2, to: 3 },
      },
      hasDetail: true,
    });
    expect(
      previewTool(
        tool("FindInAsset", {
          input: { assetId: "asset-1", query: "revenue" },
          output: {
            fileName: "report.pdf",
            results: [{ kind: "page", number: 3, label: "3", excerpt: "e".repeat(500) }],
          },
        }),
      ),
    ).toMatchObject({
      input: { assetId: "asset-1", query: "revenue" },
      output: { fileName: "report.pdf", results: [{}] },
    });
  });

  it("keeps the link title and range but not the page", () => {
    expect(
      previewTool(
        tool("ViewLink", {
          input: { url: "https://example.com/post", section: 2 },
          output: {
            url: "https://example.com/post",
            title: "Post",
            delivery: "text",
            text: "t".repeat(9000),
            range: { from: 2, to: 2 },
          },
        }),
      ).output,
    ).toStrictEqual({
      url: "https://example.com/post",
      title: "Post",
      delivery: "text",
      range: { from: 2, to: 2 },
    });
  });

  it("keeps looked-up emoji names", () => {
    expect(
      previewTool(
        tool("LookupEmoji", {
          input: { emojis: [":party:"] },
          output: {
            results: [{ name: "party", description: "d".repeat(700), animated: false }],
            notFound: [],
          },
        }),
      ),
    ).toMatchObject({ input: { emojis: [":party:"] }, output: { results: [{ name: "party" }] } });
  });

  it("keeps the app builder's preview and publish request whole", () => {
    const input = { appId: "app-1", versionId: "version-3" };
    const shown = tool("ShowAppPreview", {
      input,
      providerExecuted: false,
      output: {
        status: "ready",
        appId: "app-1",
        appName: "Standup Poll",
        versionId: "version-3",
        versionNumber: 3,
        playgroundUrl: "https://app.reintersect.com/dev/app-1?version=version-3",
        environmentUrl: "https://app.reintersect.com/settings/developer/apps/app-1/environment",
      },
    });
    const proposed = tool("ProposeAppPublish", {
      input,
      providerExecuted: false,
      output: {
        status: "proposed",
        requestId: "request-1",
        appId: "app-1",
        appName: "Standup Poll",
        versionId: "version-3",
        versionNumber: 3,
        reviewUrl: "https://app.reintersect.com/apps/install?publish=request-1",
        reviewer: "admins",
        firstPublish: false,
        accessChanges: ["egress_hosts", "scopes"],
      },
    });
    const refused = tool("ProposeAppPublish", {
      input,
      output: { status: "failed", reason: "already-published" },
    });

    expect(previewTool(shown)).toStrictEqual({ ...shown, hasDetail: false });
    expect(previewTool(proposed)).toStrictEqual({ ...proposed, hasDetail: false });
    expect(previewTool(refused)).toStrictEqual({ ...refused, hasDetail: false });
  });

  it("falls back to the generic shape for a tool it does not know", () => {
    expect(
      previewTool(tool("Mystery", { input: { a: 1 }, output: { b: 2 }, preliminary: true })),
    ).toStrictEqual({
      type: "tool-Mystery",
      toolCallId: "Mystery-1",
      state: "output-available",
      hasDetail: true,
    });
  });

  it("truncates any remaining long string", () => {
    const result = previewTool(
      tool("SearchConnectorTools", { input: { queries: [{ use_case: "u".repeat(2000) }] } }),
    );
    const [query] = (result.input as { queries: { use_case: string }[] }).queries;

    expect(query?.use_case).toHaveLength(512);
    expect(query?.use_case.endsWith("…")).toBe(true);
    expect(result).toMatchObject({ hasDetail: true });
  });
});

const LOADTEST_STEPS = 50;

const LOADTEST_BASE_MS = Date.UTC(2026, 0, 3, 9);

const loadtestLines = (count: number, seed: number) =>
  Array.from({ length: count }, (_unused, line) => `  const row${seed}x${line} = measure(row);`);

const loadtestTool = (step: number, callId: string) => {
  const path = `/reintersect/sandbox/repositories/reintersect/packages/zero-virtual-list/src/file${step}.ts`;

  switch (step % 3) {
    case 0:
      return tool("ReadFile", {
        toolCallId: callId,
        input: { path },
        output: {
          path,
          content: loadtestLines(20, step).join("\n"),
          hash: "0123abcd",
          totalLines: 20,
          truncated: false,
        },
      });
    case 1:
      return tool("EditFile", {
        toolCallId: callId,
        input: { path, edits: [{ oldText: "a", newText: loadtestLines(6, step).join("\n") }] },
        output: {
          operation: "edit",
          summary: "+6 -1",
          changes: [
            {
              path: `packages/zero-virtual-list/src/file${step}.ts`,
              status: "modified",
              patch: ["diff --git a/x b/x", "@@ -1,5 +1,10 @@", ...loadtestLines(12, step)].join(
                "\n",
              ),
              binary: false,
              additions: 6,
              deletions: 1,
              beforeHash: "before",
              afterHash: "after",
            },
          ],
        },
      });
    default:
      return tool("RunCommand", {
        toolCallId: callId,
        input: { command: "pnpm --filter @reintersect/zero-virtual-list exec vitest run" },
        output: {
          commandId: `${callId}cmd`,
          command: "pnpm --filter @reintersect/zero-virtual-list exec vitest run",
          cwd: "/reintersect/sandbox/repositories/reintersect",
          status: "completed",
          startedAt: new Date(LOADTEST_BASE_MS).toISOString(),
          finishedAt: new Date(LOADTEST_BASE_MS + 4000).toISOString(),
          exitCode: 0,
          totalBytes: 12_000,
          totalLines: 140,
          head: loadtestLines(12, step).join("\n"),
          tail: loadtestLines(5, step).join("\n"),
          omittedBytes: 9000,
          omittedLines: 120,
          modelOutputTruncated: true,
        },
      });
  }
};

const LOADTEST_TURN = parts(
  ...Array.from({ length: LOADTEST_STEPS }, (_unused, step) => {
    const startedAt = LOADTEST_BASE_MS + step * 6000;

    return [
      { type: "step-start", startedAt },
      {
        type: "reasoning",
        state: "done",
        text: `**Checking step ${step}**\n\n${"The measurement lands a frame early. ".repeat(8)}`,
        startedAt,
        finishedAt: startedAt + 2000,
      },
      ...(step > 0 && step % 8 === 0
        ? [{ type: "text", state: "done", text: `Progress note ${step}.` }]
        : []),
      loadtestTool(step, `ltcodinga1call${step}`),
    ];
  }).flat(),
  { type: "text", state: "done", text: "## Summary\n\nChain expansion keeps its place." },
);

const GOLDEN_LIKE = {
  repositoryWork: parts(
    { type: "tool-ListRepositories", state: "output-available", toolCallId: "repos", output: {} },
    { type: "tool-OpenRepository", state: "output-available", toolCallId: "open", output: {} },
    {
      type: "tool-ReadFile",
      state: "output-available",
      toolCallId: "read",
      input: { path: "src/index.ts" },
      output: {},
    },
    {
      type: "tool-RunCommand",
      state: "input-available",
      toolCallId: "command",
      input: { command: "pnpm test" },
    },
  ),
  thoughtsAroundTool: parts(
    { type: "step-start", startedAt: 1000 },
    { type: "reasoning", state: "done", text: "First thought." },
    {
      type: "tool-SetTodos",
      state: "output-available",
      toolCallId: "todos-1",
      input: { todos: [] },
    },
    { type: "reasoning", state: "streaming", text: "**Regrouping**\nSecond body." },
  ),
  connectorActivity: parts(
    { type: "step-start", startedAt: 1000 },
    { type: "tool-SearchConnectorTools", state: "input-streaming", toolCallId: "search-1" },
    { type: "tool-ConnectorWorkbench", state: "input-streaming", toolCallId: "workbench-1" },
    { type: "tool-ViewAsset", state: "input-available", toolCallId: "view-1" },
  ),
};

const CAP_CASES = [
  ...Object.entries(GOLDEN_LIKE).map(([name, messageParts]) => ({ name, parts: messageParts })),
  ...ASSISTANT_VARIANTS.map(({ name, message }) => ({ name, parts: parts(...message.parts) })),
  { name: "pendingChoice", parts: parts(...pendingChoiceMessage().parts) },
  { name: "pendingConnect", parts: parts(...pendingConnectMessage().parts) },
  { name: "loadtestCodingTurn", parts: LOADTEST_TURN },
];

const isPendingChoice = (projected: TranscriptItemPreview) =>
  projected.type === "tool-multiChoice" &&
  "state" in projected &&
  projected.state === "input-available" &&
  !("output" in projected);

describe("preview size", () => {
  it("builds a loadtest-shaped turn whose parts are far heavier than their previews", () => {
    const transcript = foldAssistantTranscript(LOADTEST_TURN);
    const shown = transcript.items.filter(({ hidden }) => !hidden);

    expect(shown).toHaveLength(LOADTEST_STEPS * 2);
    expect(
      shown.every(
        (entry) =>
          JSON.stringify(projectItemPreview(entry)).length < JSON.stringify(entry.part).length,
      ),
    ).toBe(true);
  });

  it.each(CAP_CASES)("keeps every $name item preview within 4KB", ({ parts: messageParts }) => {
    const oversized = foldAssistantTranscript(messageParts)
      .items.map((entry) => ({ partIndex: entry.partIndex, projected: projectItemPreview(entry) }))
      .filter(({ projected }) => !isPendingChoice(projected))
      .map(({ partIndex, projected }) => ({ partIndex, size: JSON.stringify(projected).length }))
      .filter(({ size }) => size > PREVIEW_BYTE_CAP);

    expect(oversized).toStrictEqual([]);
  });

  it("exempts pending question sets from the cap by keeping their input whole", () => {
    const pending = CAP_CASES.flatMap(({ parts: messageParts }) =>
      foldAssistantTranscript(messageParts).items.flatMap((entry) => {
        const projected = projectItemPreview(entry);

        return isPendingChoice(projected) ? [{ part: entry.part, projected }] : [];
      }),
    );

    expect(pending.length).toBeGreaterThan(0);
    expect(
      pending.map(({ projected }) => (projected as TranscriptToolItemPreview).input),
    ).toStrictEqual(pending.map(({ part }) => (part as { input?: unknown }).input));
  });

  it.each(CAP_CASES)("keeps every $name item preview plain data", ({ parts: messageParts }) => {
    const previews = foldAssistantTranscript(messageParts).items.map(projectItemPreview);

    expect(JSON.parse(JSON.stringify(previews))).toEqual(previews);
  });
});
