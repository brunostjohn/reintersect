import type { TranscriptItemPreview, TranscriptPart, TranscriptToolItemPreview } from "./types.ts";
import { Option } from "effect";
import { describe, expect, it } from "vitest";
import {
  HARNESS_CLAUDE_ACTIVITY_PARTS,
  HARNESS_CLAUDE_TURN_PARTS,
  HARNESS_CODEX_TURN_PARTS,
} from "#agentFixtures/index";
import { foldAssistantTranscript } from "./fold.ts";
import { projectItemPreview } from "./preview.ts";
import { PREVIEW_COMMAND_MAX_LENGTH } from "./previewFields.ts";
import { commandReads, unwrapShellCommand } from "./shellCommand.ts";

const PREVIEW_BYTE_CAP = 4096;

const parts = (values: ReadonlyArray<unknown>) => values as TranscriptPart[];

const previewTool = (part: unknown) =>
  projectItemPreview({
    partIndex: 1,
    stepIndex: 0,
    segmentAnchor: 0,
    hidden: false,
    part: part as TranscriptPart,
  }) as TranscriptToolItemPreview;

const harness = (name: string, fields: Record<string, unknown>) => ({
  type: `tool-${name}`,
  toolCallId: `${name}-1`,
  state: "output-available",
  providerExecuted: true,
  ...fields,
});

const dynamicTool = (toolName: string, fields: Record<string, unknown>) => ({
  type: "dynamic-tool",
  toolName,
  toolCallId: `${toolName}-1`,
  state: "output-available",
  providerExecuted: true,
  ...fields,
});

const projectedTurn = (messageParts: ReadonlyArray<unknown>) =>
  Object.fromEntries(
    foldAssistantTranscript(parts([{ type: "step-start" }, ...messageParts])).items.flatMap(
      (item) =>
        "toolCallId" in item.part
          ? [[item.part.toolCallId, projectItemPreview(item)] as const]
          : [],
    ),
  ) as Record<string, TranscriptItemPreview>;

const claudeShell = (stdout: string) => ({
  stdout,
  stderr: "",
  interrupted: false,
  isImage: false,
  noOutputExpected: false,
});

const codexShell = (command: string, commandActions: unknown[]) =>
  harness("bash", {
    input: { command: `/bin/bash -lc '${command}'`, commandActions },
    output: { exitCode: 0, output: "o".repeat(6000), status: "completed" },
  });

const previewReads = (input: unknown) =>
  commandReads(input, (input as { command: string }).command);

const detailReads = (command: string, actions: unknown[]) =>
  commandReads(
    { command: `/bin/bash -lc '${command}'`, commandActions: actions },
    unwrapShellCommand(`/bin/bash -lc '${command}'`),
  );

describe("Claude Code turn previews", () => {
  const previews = projectedTurn(HARNESS_CLAUDE_TURN_PARTS);

  it("keeps a written file's path and derives its line counts", () => {
    expect(previews.toolu_013x2sWyGEwsCfyZdUY3kSMi).toStrictEqual({
      type: "tool-write",
      toolCallId: "toolu_013x2sWyGEwsCfyZdUY3kSMi",
      state: "output-available",
      providerExecuted: true,
      input: { file_path: "spike-notes.md" },
      output: {
        type: "create",
        filePath: "spike-notes.md",
        changes: [{ path: "spike-notes.md", status: "created", additions: 1, deletions: 0 }],
      },
      hasDetail: true,
    });
  });

  it("keeps the read range but not the file content", () => {
    expect(previews.toolu_01AjCxn4T1cuTyqrQ4xUbwrn).toStrictEqual({
      type: "tool-read",
      toolCallId: "toolu_01AjCxn4T1cuTyqrQ4xUbwrn",
      state: "output-available",
      providerExecuted: true,
      input: { file_path: "spike-notes.md" },
      output: {
        type: "text",
        file: { filePath: "spike-notes.md", numLines: 2, startLine: 1, totalLines: 2 },
      },
      hasDetail: true,
    });
  });

  it("keeps the command and its status but not its output", () => {
    expect(previews.toolu_013pt3Hpez8bUkn9bRvTdx2p).toStrictEqual({
      type: "tool-bash",
      toolCallId: "toolu_013pt3Hpez8bUkn9bRvTdx2p",
      state: "output-available",
      providerExecuted: true,
      input: { command: "uname -a && ls -la", description: "Show system info and list directory" },
      output: { interrupted: false, isImage: false },
      hasDetail: true,
    });
  });

  it("derives an edit's line counts from its structured patch", () => {
    expect(previews.toolu_01P9h37w8s1BaccKDMY23VqD).toStrictEqual({
      type: "tool-edit",
      toolCallId: "toolu_01P9h37w8s1BaccKDMY23VqD",
      state: "output-available",
      providerExecuted: true,
      input: { file_path: "spike-notes.md" },
      output: {
        filePath: "spike-notes.md",
        changes: [{ path: "spike-notes.md", status: "modified", additions: 1, deletions: 1 }],
      },
      hasDetail: true,
    });
  });

  it("keeps a quiet tool hidden", () => {
    expect(previews.toolu_01As46UsAjSoVvp66SFAzzvr).toStrictEqual({
      type: "tool-ToolSearch",
      hidden: true,
      hasDetail: true,
    });
  });
});

describe("Claude Code activity previews", () => {
  const previews = projectedTurn(HARNESS_CLAUDE_ACTIVITY_PARTS);

  it("keeps a background command's task id", () => {
    expect(previews.toolu_01J5HmMZhwN3F7FgjxQ8Q1Wj).toMatchObject({
      input: {
        command: "for i in 1 2 3 4 5 6 7 8; do echo tick $i; sleep 5; done",
        description: "Run background tick loop",
        run_in_background: true,
      },
      output: { interrupted: false, isImage: false, backgroundTaskId: "b92sw9t6q" },
      hasDetail: true,
    });
  });

  it("keeps what a subagent row shows and drops its prompt", () => {
    expect(previews.toolu_01F29zprcFtGYnUJZHkSZbuD).toStrictEqual({
      type: "tool-Agent",
      toolCallId: "toolu_01F29zprcFtGYnUJZHkSZbuD",
      state: "output-available",
      providerExecuted: true,
      input: {
        description: "List files in cwd",
        subagent_type: "general-purpose",
        run_in_background: true,
      },
      output: { status: "async_launched", isAsync: true, agentId: "a621105fc80f33c9a" },
      hasDetail: true,
    });
  });

  it("keeps a read of the harness's own output hidden", () => {
    expect(previews.toolu_01KTAGM8ZRqWjYTyVGSXHR96).toStrictEqual({
      type: "tool-read",
      hidden: true,
      hasDetail: true,
    });
  });

  it("keeps the status of a subagent that finished in the foreground", () => {
    expect(
      previewTool(
        harness("Task", {
          input: { description: "Audit", prompt: "p".repeat(3000), subagent_type: "Explore" },
          output: {
            status: "completed",
            content: [{ type: "text", text: "t".repeat(3000) }],
            totalDurationMs: 4200,
          },
        }),
      ),
    ).toMatchObject({
      input: { description: "Audit", subagent_type: "Explore" },
      output: { status: "completed" },
      hasDetail: true,
    });
  });
});

describe("Codex turn previews", () => {
  const previews = projectedTurn(HARNESS_CODEX_TURN_PARTS);

  it("derives the patched files and keeps the exit code", () => {
    expect(previews.call_vUzycYw5S3FtFBttI9EcQMjG).toStrictEqual({
      type: "tool-apply_patch",
      toolCallId: "call_vUzycYw5S3FtFBttI9EcQMjG",
      state: "output-available",
      providerExecuted: true,
      input: { files: [{ operation: "Add", path: "spike-notes.md", additions: 1, deletions: 0 }] },
      output: { exitCode: 0 },
      hasDetail: true,
    });
    expect(previews.call_oV7NI13rvL7YpT7EJjzB5FeG).toMatchObject({
      input: {
        files: [{ operation: "Update", path: "spike-notes.md", additions: 1, deletions: 1 }],
      },
      output: { exitCode: 0 },
    });
  });

  it("keeps a file change its patch covers hidden", () => {
    expect(previews["harness-file-change-1ceBXabnVr2VAhVw"]).toStrictEqual({
      type: "dynamic-tool",
      hidden: true,
      hasDetail: true,
    });
  });

  it("unwraps the shell wrapper and keeps the exit status", () => {
    expect(previews.call_IxSBTSgu1txCrap3EQk41p8k).toStrictEqual({
      type: "tool-bash",
      toolCallId: "call_IxSBTSgu1txCrap3EQk41p8k",
      state: "output-available",
      providerExecuted: true,
      input: { command: "cat spike-notes.md" },
      output: { exitCode: 0, status: "completed" },
      hasDetail: true,
    });
  });

  it("keeps a command that never exited and a failed command's error", () => {
    expect(
      previewTool(
        harness("bash", {
          input: { command: "/bin/bash -lc 'pnpm test'" },
          output: { exitCode: null, output: "", status: "failed" },
        }),
      ).output,
    ).toStrictEqual({ exitCode: null, status: "failed" });

    const failed = previewTool(
      harness("bash", {
        state: "output-error",
        input: { command: "pnpm test" },
        errorText: `Exit code: 1 ${"x".repeat(2000)}`,
      }),
    );

    expect(failed.errorText).toHaveLength(512);
    expect(failed.errorText?.startsWith("Exit code: 1")).toBe(true);
  });
});

describe("shell read actions", () => {
  const actions = [
    { type: "search", command: 'rg -n "type Token" src', query: "type Token", path: "src" },
    { type: "listFiles", command: "ls src", path: "src" },
    {
      type: "read",
      command: "cat src/parser.ts",
      name: "parser.ts",
      path: "/reintersect/sandbox/src/parser.ts",
    },
  ];

  it("keeps the reported actions so preview and detail split the same reads", () => {
    const command = 'rg -n "type Token" src && ls src && cat src/parser.ts';
    const projected = previewTool(codexShell(command, actions));

    expect(projected.input).toStrictEqual({ command, commandActions: actions });
    expect(previewReads(projected.input)).toStrictEqual(detailReads(command, actions));
    expect(previewReads(projected.input)).toStrictEqual(
      Option.some([
        { kind: "search", query: "type Token", path: "src" },
        { kind: "list", path: "src" },
        { kind: "read", path: "/reintersect/sandbox/src/parser.ts" },
      ]),
    );
  });

  it("keeps an action that is not a read so the preview runs the command too", () => {
    const command = "cat a.ts && pnpm test";
    const mixed = [
      { type: "read", command: "cat a.ts", name: "a.ts", path: "a.ts" },
      { type: "unknown", command: "pnpm test" },
    ];

    expect(previewReads(previewTool(codexShell(command, mixed)).input)).toStrictEqual(
      Option.none(),
    );
    expect(detailReads(command, mixed)).toStrictEqual(Option.none());
  });

  it("truncates a long command and drops its actions", () => {
    const command = `cat ${"a".repeat(600)}.ts`;
    const projected = previewTool(
      codexShell(command, [{ type: "read", command, name: "a.ts", path: "a.ts" }]),
    );
    const input = projected.input as { command: string };

    expect(input.command).toHaveLength(PREVIEW_COMMAND_MAX_LENGTH);
    expect(input.command.startsWith("cat aaa")).toBe(true);
    expect(input.command.endsWith("…")).toBe(true);
    expect(projected.input).not.toHaveProperty("commandActions");
    expect(projected.hasDetail).toBe(true);
  });

  it("keeps the actions of a command just shorter than the bound", () => {
    const command = `cat ${"a".repeat(PREVIEW_COMMAND_MAX_LENGTH - 8)}.ts`;
    const projected = previewTool(
      codexShell(command, [{ type: "read", command, name: "a.ts", path: "a.ts" }]),
    );

    expect(command).toHaveLength(PREVIEW_COMMAND_MAX_LENGTH - 1);
    expect(projected.input).toMatchObject({ command, commandActions: [{ path: "a.ts" }] });
  });
});

describe("file tool previews", () => {
  it("counts a rewritten file from its structured patch", () => {
    expect(
      previewTool(
        harness("write", {
          input: { file_path: "a.ts", content: "x\ny\n" },
          output: {
            type: "update",
            filePath: "a.ts",
            content: "x\ny\n",
            structuredPatch: [
              { oldStart: 1, oldLines: 1, newStart: 1, newLines: 2, lines: ["-a", "+x", "+y"] },
            ],
            originalFile: "a\n",
          },
        }),
      ).output,
    ).toStrictEqual({
      type: "update",
      filePath: "a.ts",
      changes: [{ path: "a.ts", status: "modified", additions: 2, deletions: 1 }],
    });
  });

  it("counts an edit without a structured patch from its replacement", () => {
    expect(
      previewTool(
        harness("edit", {
          input: { file_path: "a.ts", old_string: "a\nb", new_string: "c" },
          output: { filePath: "a.ts", structuredPatch: [] },
        }),
      ).output,
    ).toStrictEqual({
      filePath: "a.ts",
      changes: [{ path: "a.ts", status: "modified", additions: 1, deletions: 2 }],
    });
  });

  it("keeps a pending edit's path without changes", () => {
    expect(
      previewTool(
        harness("edit", {
          state: "input-available",
          input: { file_path: "a.ts", old_string: "a", new_string: "b" },
        }),
      ),
    ).toStrictEqual({
      type: "tool-edit",
      toolCallId: "edit-1",
      state: "input-available",
      providerExecuted: true,
      input: { file_path: "a.ts" },
      hasDetail: true,
    });
  });

  it("counts an inserted notebook cell and leaves other notebook edits uncounted", () => {
    const notebook = (editMode: string) =>
      previewTool(
        harness("NotebookEdit", {
          input: {
            notebook_path: "analysis.ipynb",
            new_source: "print(1)\nprint(2)",
            edit_mode: editMode,
            cell_type: "code",
          },
          output: {
            new_source: "print(1)\nprint(2)",
            edit_mode: editMode,
            notebook_path: "analysis.ipynb",
            original_file: "{}",
            updated_file: "{}",
          },
        }),
      );

    expect(notebook("insert")).toMatchObject({
      input: { notebook_path: "analysis.ipynb", edit_mode: "insert" },
      output: {
        changes: [{ path: "analysis.ipynb", status: "modified", additions: 2, deletions: 0 }],
      },
      hasDetail: true,
    });
    expect(notebook("replace").output).toStrictEqual({
      changes: [{ path: "analysis.ipynb", status: "modified", additions: 0, deletions: 0 }],
    });
  });

  it("keeps an image view's path", () => {
    expect(
      previewTool(
        harness("view_image", {
          input: { path: "/work/screenshot.png" },
          output: { image_url: `data:image/png;base64,${"A".repeat(5000)}` },
        }),
      ),
    ).toMatchObject({ input: { path: "/work/screenshot.png" }, output: {}, hasDetail: true });
  });

  it("keeps the search pattern and match counts but not the matches", () => {
    expect(
      previewTool(
        harness("glob", {
          input: { pattern: "**/*.ts", path: "src" },
          output: { filenames: ["src/a.ts", "src/b.ts"], durationMs: 12, numFiles: 2 },
        }),
      ),
    ).toMatchObject({ input: { pattern: "**/*.ts", path: "src" }, output: { numFiles: 2 } });
    expect(
      previewTool(
        harness("grep", {
          input: {
            pattern: "Token",
            path: "src",
            glob: "*.ts",
            output_mode: "content",
            "-n": true,
          },
          output: {
            mode: "content",
            numFiles: 1,
            filenames: [],
            content: "a:1:Token",
            numLines: 1,
          },
        }),
      ),
    ).toMatchObject({
      input: { pattern: "Token", path: "src", glob: "*.ts" },
      output: { mode: "content", numFiles: 1, numLines: 1 },
    });
  });
});

describe("Codex patch previews", () => {
  it("derives every file of a patch, moves included, and a failed exit code", () => {
    const envelope = [
      "*** Begin Patch",
      "*** Add File: src/new.ts",
      "+export const a = 1;",
      "+export const b = 2;",
      "*** Delete File: src/old.ts",
      "*** Update File: src/a.ts",
      "*** Move to: src/b.ts",
      "@@",
      "-const a = 1;",
      "+const b = 1;",
      "*** End Patch",
      "",
    ].join("\n");

    expect(
      previewTool(
        harness("apply_patch", {
          input: envelope,
          output: "Exit code: 1\nWall time: 0 seconds\nOutput:\nerror: src/old.ts not found\n",
        }),
      ),
    ).toMatchObject({
      input: {
        files: [
          { operation: "Add", path: "src/new.ts", additions: 2, deletions: 0 },
          { operation: "Delete", path: "src/old.ts", additions: 0, deletions: 0 },
          {
            operation: "Update",
            path: "src/a.ts",
            movePath: "src/b.ts",
            additions: 1,
            deletions: 1,
          },
        ],
      },
      output: { exitCode: 1 },
      hasDetail: true,
    });
  });

  it("caps a large patch's files and flags the cut", () => {
    const sections = Array.from(
      { length: 14 },
      (_unused, index) => `*** Add File: src/file${index}.ts\n+export const value = ${index};`,
    );
    const input = (previewTool(
      harness("apply_patch", {
        input: `*** Begin Patch\n${sections.join("\n")}\n*** End Patch\n`,
        output: "Exit code: 0\n",
      }),
    ).input ?? {}) as { files: { path: string }[]; filesTruncated?: boolean };

    expect(input.files).toHaveLength(12);
    expect(input.files.at(-1)?.path).toBe("src/file11.ts");
    expect(input.filesTruncated).toBe(true);
  });

  it("previews a file change no patch covers in full", () => {
    const change = dynamicTool("fileChange", {
      input: { event: "delete", path: "old.md" },
      output: { event: "delete", path: "old.md" },
    });

    expect(projectedTurn([change])["fileChange-1"]).toStrictEqual({ ...change, hasDetail: false });
  });
});

describe("web previews", () => {
  const sources = Array.from({ length: 12 }, (_unused, index) => ({
    title: `Result ${index}`,
    url: `https://example.com/${index}`,
  }));

  it("keeps the query and the first unique result links", () => {
    const [first] = sources;
    const projected = previewTool(
      harness("webSearch", {
        input: { query: "sandbox network policy" },
        output: {
          query: "sandbox network policy",
          results: [
            {
              tool_use_id: "srvtoolu_1",
              content: [
                ...sources,
                first,
                { title: "Too long", url: `https://example.com/${"x".repeat(2100)}` },
              ],
            },
            "Sandboxes allow all outbound traffic by default. ".repeat(80),
          ],
          durationSeconds: 2.4,
        },
      }),
    );

    expect(projected).toMatchObject({
      input: { query: "sandbox network policy" },
      output: {
        query: "sandbox network policy",
        sources: sources.slice(0, 10),
        sourcesTruncated: true,
      },
      hasDetail: true,
    });
  });

  it("keeps a long source url whole", () => {
    const url = `https://example.com/search?q=${"a".repeat(1500)}`;

    expect(
      previewTool(
        harness("webSearch", {
          input: { query: "long links" },
          output: { results: [{ content: [{ url, title: "Long" }] }] },
        }),
      ).output,
    ).toStrictEqual({ sources: [{ url, title: "Long" }] });
  });

  it("covers a Codex search that reports no links", () => {
    const search = harness("webSearch", {
      input: { query: "sandbox network policy" },
      output: { type: "search", query: "sandbox network policy" },
    });

    expect(previewTool(search)).toStrictEqual({
      ...search,
      output: { ...search.output, sources: [] },
      hasDetail: false,
    });
  });

  it("keeps the fetched url and a truncated prompt", () => {
    const projected = previewTool(
      harness("WebFetch", {
        input: { url: "https://example.com/post", prompt: `Summarize ${"p".repeat(600)}` },
        output: { code: 200, result: "r".repeat(5000), url: "https://example.com/post" },
      }),
    );
    const input = projected.input as { url: string; prompt: string };

    expect(input.url).toBe("https://example.com/post");
    expect(input.prompt).toHaveLength(512);
    expect(projected).toMatchObject({ output: {}, hasDetail: true });
  });
});

describe("plan and task previews", () => {
  it("keeps a Codex plan's explanation and steps", () => {
    const plan = [
      { step: "Read the parser", status: "in_progress" },
      { step: "Find where tokens are defined", status: "pending" },
    ];

    expect(
      previewTool(
        harness("update_plan", {
          input: { explanation: "Reading before changing anything.", plan },
          output: "Plan updated",
        }),
      ),
    ).toMatchObject({
      input: { explanation: "Reading before changing anything.", plan },
      output: {},
    });
  });

  it("keeps the first task subjects and statuses and flags the cut", () => {
    const tasks = Array.from({ length: 25 }, (_unused, index) => ({
      id: `${index}`,
      subject: `Task ${index}`,
      status: index === 0 ? "in_progress" : "pending",
      activeForm: `Working on task ${index}`,
      owner: "agent",
      blockedBy: [],
    }));

    expect(previewTool(harness("TaskList", { input: {}, output: { tasks } })).output).toStrictEqual(
      {
        tasks: tasks
          .slice(0, 20)
          .map(({ subject, status, activeForm }) => ({ subject, status, activeForm })),
        tasksTruncated: true,
      },
    );
    expect(
      previewTool(
        harness("TaskCreate", {
          input: { subject: "Ship", description: "d".repeat(900), activeForm: "Shipping" },
          output: { task: { id: "1", subject: "Ship" } },
        }),
      ),
    ).toMatchObject({ input: {}, output: {}, hasDetail: true });
  });

  it("truncates a proposed plan", () => {
    const plan = `# Plan\n\n${"Change the reader. ".repeat(60)}`;
    const projected = previewTool(
      harness("ExitPlanMode", { input: { plan }, output: { plan, isAgent: false } }),
    );
    const kept = (projected.input as { plan: string }).plan;

    expect(kept).toHaveLength(512);
    expect(kept.startsWith("# Plan")).toBe(true);
    expect(projected.output).toStrictEqual({ plan: kept });
  });

  it("keeps the skill name and what a monitor watches", () => {
    expect(
      previewTool(
        harness("Skill", {
          input: { skill: "dev-stacks", args: "a".repeat(800) },
          output: { success: true, commandName: "dev-stacks" },
        }),
      ),
    ).toMatchObject({ input: { skill: "dev-stacks" }, output: {} });
    expect(
      previewTool(
        harness("Monitor", {
          input: {
            description: "Watch the build",
            command: "tail -f build.log",
            ws: { url: "ws://127.0.0.1:4100/events", headers: { authorization: "Bearer x" } },
            timeout_ms: 60_000,
          },
        }),
      ).input,
    ).toStrictEqual({
      description: "Watch the build",
      command: "tail -f build.log",
      ws: { url: "ws://127.0.0.1:4100/events" },
    });
  });
});

describe("subagent messaging previews", () => {
  it("keeps who Claude messaged, what it said and whether it was delivered", () => {
    expect(
      previewTool(
        harness("SendMessage", {
          input: { to: "abaab2e3eec37b986", summary: "Check the tests", message: "m".repeat(900) },
          output: {
            success: true,
            message: "Message queued for delivery to abaab2e3eec37b986 at its next tool round.",
            pin: { id: "abaab2e3eec37b986" },
          },
        }),
      ),
    ).toStrictEqual({
      type: "tool-SendMessage",
      toolCallId: "SendMessage-1",
      state: "output-available",
      providerExecuted: true,
      input: {
        to: "abaab2e3eec37b986",
        summary: "Check the tests",
        message: `${"m".repeat(511)}…`,
      },
      output: {
        success: true,
        message: "Message queued for delivery to abaab2e3eec37b986 at its next tool round.",
        pin: { id: "abaab2e3eec37b986" },
      },
      hasDetail: true,
    });
  });

  it("keeps a send that never reached the subagent", () => {
    expect(
      previewTool(
        harness("SendMessage", {
          input: { to: "abaab2e3eec37b986", message: "Stop." },
          output: { success: false, message: "Agent was stopped by the user." },
        }),
      ),
    ).toMatchObject({
      input: { to: "abaab2e3eec37b986", message: "Stop." },
      output: { success: false, message: "Agent was stopped by the user." },
      hasDetail: false,
    });
  });

  it("keeps Codex's target, message and each agent's state", () => {
    const agents = [{ agentId: "thread-1", status: "completed", message: "pong" }];

    expect(
      [
        harness("send_input", {
          input: { target: "thread-1", message: "ping" },
          output: { agents },
        }),
        harness("wait_agent", {
          input: { targets: ["thread-1"] },
          output: { timedOut: false, agents },
        }),
        harness("close_agent", { input: { target: "thread-1" }, output: { agents } }),
        harness("resume_agent", {
          input: { target: "thread-1" },
          output: { agents: [{ agentId: "thread-1", status: "pendingInit" }] },
        }),
      ].map((part) => {
        const { input, output, hasDetail } = previewTool(part);

        return { input, output, hasDetail };
      }),
    ).toStrictEqual([
      { input: { target: "thread-1", message: "ping" }, output: { agents }, hasDetail: false },
      { input: { targets: ["thread-1"] }, output: { timedOut: false, agents }, hasDetail: false },
      { input: { target: "thread-1" }, output: { agents }, hasDetail: false },
      {
        input: { target: "thread-1" },
        output: { agents: [{ agentId: "thread-1", status: "pendingInit" }] },
        hasDetail: false,
      },
    ]);
  });

  it("caps a long wait's agents and their replies", () => {
    const agents = Array.from({ length: 12 }, (_unused, index) => ({
      agentId: `thread-${index}`,
      status: "completed",
      message: "r".repeat(1000),
    }));
    const kept = agents.slice(0, 10);
    const { input, output } = previewTool(
      harness("wait_agent", {
        input: { targets: agents.map(({ agentId }) => agentId) },
        output: { timedOut: false, agents },
      }),
    );

    expect(input).toStrictEqual({
      targets: kept.map(({ agentId }) => agentId),
      targetsTruncated: true,
    });
    expect(output).toStrictEqual({
      timedOut: false,
      agents: kept.map((agent) => ({ ...agent, message: `${"r".repeat(199)}…` })),
      agentsTruncated: true,
    });
  });

  it("keeps a Codex spawn's description and agent id like Claude's", () => {
    expect(
      previewTool(
        harness("Agent", {
          input: { description: "Reply pong", prompt: "Reply pong", reasoningEffort: "medium" },
          output: { status: "async_launched", isAsync: true, agentId: "thread-1" },
        }),
      ),
    ).toMatchObject({
      type: "tool-Agent",
      input: { description: "Reply pong" },
      output: { status: "async_launched", isAsync: true, agentId: "thread-1" },
      hasDetail: true,
    });
  });
});

describe("dynamic and unknown harness tools", () => {
  it("keeps an MCP tool's name and nothing else", () => {
    expect(
      previewTool(
        dynamicTool("mcp__linear__list_issues", {
          input: { team: "web" },
          output: { content: [{ type: "text", text: "t".repeat(5000) }] },
        }),
      ),
    ).toStrictEqual({
      type: "dynamic-tool",
      toolName: "mcp__linear__list_issues",
      toolCallId: "mcp__linear__list_issues-1",
      state: "output-available",
      hasDetail: true,
    });
  });

  it("truncates a dynamic tool's error", () => {
    const projected = previewTool(
      dynamicTool("mcp__linear__list_issues", {
        state: "output-error",
        input: { team: "web" },
        errorText: `MCP error ${"e".repeat(2000)}`,
      }),
    );

    expect(projected).toMatchObject({ type: "dynamic-tool", state: "output-error" });
    expect(projected.errorText).toHaveLength(512);
  });

  it("falls back to the generic shape for a harness tool without a payload", () => {
    expect(
      previewTool(harness("LSP", { input: { operation: "hover" }, output: { result: "r" } })),
    ).toStrictEqual({
      type: "tool-LSP",
      toolCallId: "LSP-1",
      state: "output-available",
      hasDetail: true,
    });
  });
});

const HEAVY_PARTS = [
  harness("bash", {
    toolCallId: "heavy-bash",
    input: { command: `pnpm test ${"--flag ".repeat(400)}`, description: "d".repeat(900) },
    output: claudeShell("s".repeat(60_000)),
  }),
  codexShell(
    'rg -n "x" src && ls src',
    Array.from({ length: 2 }, () => ({ type: "listFiles", command: "ls src", path: "src" })),
  ),
  harness("write", {
    toolCallId: "heavy-write",
    input: { file_path: "a.ts", content: "line\n".repeat(10_000) },
    output: { type: "create", filePath: "a.ts", content: "line\n".repeat(10_000) },
  }),
  harness("edit", {
    toolCallId: "heavy-edit",
    input: { file_path: "a.ts", old_string: "o".repeat(9000), new_string: "n".repeat(9000) },
    output: {
      filePath: "a.ts",
      originalFile: "f".repeat(30_000),
      structuredPatch: [
        { oldStart: 1, oldLines: 400, newStart: 1, newLines: 400, lines: Array(800).fill("+x") },
      ],
    },
  }),
  harness("apply_patch", {
    toolCallId: "heavy-patch",
    input: Array.from(
      { length: 40 },
      (_unused, index) => `*** Add File: src/generated/file${index}.ts\n${"+x\n".repeat(200)}`,
    ).join(""),
    output: "Exit code: 0\n",
  }),
  harness("webSearch", {
    toolCallId: "heavy-search",
    input: { query: "q".repeat(900) },
    output: {
      results: [
        {
          content: Array.from({ length: 50 }, (_unused, index) => ({
            title: `Result ${index} ${"t".repeat(40)}`,
            url: `https://example.com/articles/${index}/${"segment/".repeat(8)}`,
          })),
        },
      ],
    },
  }),
  harness("TaskList", {
    toolCallId: "heavy-tasks",
    output: {
      tasks: Array.from({ length: 100 }, (_unused, index) => ({
        subject: `Task ${index}`,
        status: "pending",
        activeForm: `Doing task ${index}`,
        description: "d".repeat(400),
      })),
    },
  }),
  harness("Agent", {
    toolCallId: "heavy-agent",
    input: { description: "Audit", prompt: "p".repeat(20_000), subagent_type: "Explore" },
    output: { status: "completed", content: [{ type: "text", text: "r".repeat(20_000) }] },
  }),
  harness("ExitPlanMode", {
    toolCallId: "heavy-plan",
    input: { plan: "p".repeat(20_000) },
    output: { plan: "p".repeat(20_000) },
  }),
];

const CAP_CASES = [
  { name: "claudeTurn", parts: HARNESS_CLAUDE_TURN_PARTS },
  { name: "claudeActivity", parts: HARNESS_CLAUDE_ACTIVITY_PARTS },
  { name: "codexTurn", parts: HARNESS_CODEX_TURN_PARTS },
  { name: "heavyHarnessTools", parts: HEAVY_PARTS },
];

describe("harness preview size", () => {
  it.each(CAP_CASES)("keeps every $name preview within 4KB", ({ parts: messageParts }) => {
    const sizes = Object.values(projectedTurn(messageParts)).map(
      (projected) => JSON.stringify(projected).length,
    );

    expect(sizes.length).toBeGreaterThan(0);
    expect(sizes.filter((size) => size > PREVIEW_BYTE_CAP)).toStrictEqual([]);
  });

  it("keeps heavy harness previews far lighter than their parts and expandable", () => {
    const previews = projectedTurn(HEAVY_PARTS);

    expect(
      HEAVY_PARTS.map((part) => ({
        toolCallId: part.toolCallId,
        lighter: JSON.stringify(previews[part.toolCallId]).length < JSON.stringify(part).length / 2,
        hasDetail: previews[part.toolCallId]?.hasDetail,
      })),
    ).toStrictEqual(
      HEAVY_PARTS.map(({ toolCallId }) => ({ toolCallId, lighter: true, hasDetail: true })),
    );
  });

  it.each(CAP_CASES)("keeps every $name preview plain data", ({ parts: messageParts }) => {
    const previews = projectedTurn(messageParts);

    expect(JSON.parse(JSON.stringify(previews))).toEqual(previews);
  });
});
