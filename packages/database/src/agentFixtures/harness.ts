import type { AgentFixturePart } from "./types";

const CLAUDE_UNAME_STDOUT = [
  "Linux 6ac98b9b-e6c 6.18.49 #1 SMP Thu Sep 10 19:46:46 UTC 2026 x86_64 GNU/Linux",
  "total 4",
  "drwxr-xr-x  5 reintersect reintersect 100 Sep 30 16:40 .",
  "drwxr-xr-x 11 reintersect reintersect 222 Sep 30 16:40 ..",
  "drwxr-xr-x  4 reintersect reintersect  40 Sep 22 21:43 .reintersect",
  "drwx------  2 reintersect reintersect  20 Sep 22 21:43 .reintersect-attachments",
  "drwxr-xr-x  2 reintersect reintersect   6 Sep 22 19:59 repositories",
  "-rw-r--r--  1 reintersect reintersect   6 Sep 30 16:40 spike-notes.md",
].join("\n");

const CODEX_UNAME_OUTPUT = `${[
  "Linux 3bb3a4b1-abd 6.18.49 #1 SMP Thu Sep 10 19:46:46 UTC 2026 x86_64 GNU/Linux",
  "total 4",
  "drwxr-xr-x  5 reintersect reintersect 100 Sep 30 16:41 .",
  "drwxr-xr-x 12 reintersect reintersect 236 Sep 30 16:41 ..",
  "drwxr-xr-x  4 reintersect reintersect  40 Sep 22 21:43 .reintersect",
  "drwx------  2 reintersect reintersect  20 Sep 22 21:43 .reintersect-attachments",
  "drwxr-xr-x  2 reintersect reintersect   6 Sep 22 19:59 repositories",
  "-rw-r--r--  1 reintersect reintersect   6 Sep 30 16:41 spike-notes.md",
].join("\n")}\n`;

const CLAUDE_TASK_DIRECTORY =
  "/tmp/claude-1000/-reintersect-sandbox/e294744c-4a83-4b7f-a2d4-7c232ba43925/tasks";

const claudeShellOutput = (stdout: string) => ({
  stdout,
  stderr: "",
  interrupted: false,
  isImage: false,
  noOutputExpected: false,
});

const codexPatchOutput = (marker: "A" | "M") =>
  `Exit code: 0\nWall time: 0 seconds\nOutput:\nSuccess. Updated the following files:\n${marker} spike-notes.md\n`;

export const HARNESS_CLAUDE_TURN_PARTS: ReadonlyArray<AgentFixturePart> = [
  { type: "step-start", startedAt: 1_790_795_239_048 },
  {
    type: "tool-write",
    toolCallId: "toolu_013x2sWyGEwsCfyZdUY3kSMi",
    state: "output-available",
    input: { file_path: "spike-notes.md", content: "alpha\n" },
    output: {
      type: "create",
      filePath: "spike-notes.md",
      content: "alpha\n",
      structuredPatch: [],
      originalFile: null,
      userModified: false,
    },
    providerExecuted: true,
  },
  { type: "step-start", startedAt: 1_790_795_239_050 },
  {
    type: "reasoning",
    id: "c0e484ca-0a20-4a4e-b841-c41027883697",
    text: "The tool result suggests reading back isn't necessary, but the user explicitly asked for it, so I'll go ahead and do it anyway.\n\n",
    state: "done",
    startedAt: 1_790_795_239_050,
    finishedAt: 1_790_795_239_050,
  },
  {
    type: "tool-read",
    toolCallId: "toolu_01AjCxn4T1cuTyqrQ4xUbwrn",
    state: "output-available",
    input: { file_path: "spike-notes.md" },
    output: {
      type: "text",
      file: {
        filePath: "spike-notes.md",
        content: "alpha\n",
        numLines: 2,
        startLine: 1,
        totalLines: 2,
      },
    },
    providerExecuted: true,
  },
  { type: "step-start", startedAt: 1_790_795_239_051 },
  {
    type: "tool-bash",
    toolCallId: "toolu_013pt3Hpez8bUkn9bRvTdx2p",
    state: "output-available",
    input: { command: "uname -a && ls -la", description: "Show system info and list directory" },
    output: claudeShellOutput(CLAUDE_UNAME_STDOUT),
    providerExecuted: true,
  },
  { type: "step-start", startedAt: 1_790_795_239_051 },
  {
    type: "tool-edit",
    toolCallId: "toolu_01P9h37w8s1BaccKDMY23VqD",
    state: "output-available",
    input: {
      file_path: "spike-notes.md",
      old_string: "alpha",
      new_string: "beta",
      replace_all: false,
    },
    output: {
      filePath: "spike-notes.md",
      oldString: "alpha",
      newString: "beta",
      originalFile: "alpha\n",
      structuredPatch: [
        { oldStart: 1, oldLines: 1, newStart: 1, newLines: 1, lines: ["-alpha", "+beta"] },
      ],
      userModified: false,
      replaceAll: false,
    },
    providerExecuted: true,
  },
  { type: "step-start", startedAt: 1_790_795_239_051 },
  {
    type: "text",
    text: "Grep is not in my loaded tool list, so I'll check for it.",
    state: "done",
  },
  {
    type: "tool-ToolSearch",
    toolCallId: "toolu_01As46UsAjSoVvp66SFAzzvr",
    state: "output-available",
    input: { query: "grep search files content", max_results: 5 },
    output: {
      matches: ["WebSearch", "WebFetch", "ExitPlanMode", "DesignSync", "EnterPlanMode"],
      query: "grep search files content",
      total_deferred_tools: 16,
    },
    providerExecuted: true,
  },
  { type: "step-start", startedAt: 1_790_795_239_052 },
  {
    type: "reasoning",
    id: "18a9b45d-6fdc-444e-8242-f40a40c982d8",
    text: "There's no dedicated search tool here, so I'll fall back to using grep via Bash instead, and I'll be upfront about that.\n\n",
    state: "done",
    startedAt: 1_790_795_239_052,
    finishedAt: 1_790_795_239_052,
  },
  {
    type: "text",
    text: "No dedicated search tool is available, so I'll use `grep` through Bash instead.",
    state: "done",
  },
  {
    type: "tool-bash",
    toolCallId: "toolu_01MvxevFiVvjsNQ4okTBb77w",
    state: "output-available",
    input: {
      command: "grep -rlw beta . 2>/dev/null",
      description: "Search current directory for files containing beta",
    },
    output: claudeShellOutput("spike-notes.md"),
    providerExecuted: true,
  },
  { type: "step-start", startedAt: 1_790_795_239_053 },
  {
    type: "text",
    text: "I created `spike-notes.md` with `alpha`, read it back, ran `uname -a && ls -la`, and edited the line to `beta`.\nNo dedicated search tool was available, so I ran `grep -rlw beta .` through Bash. It found only `spike-notes.md`.",
    state: "done",
  },
];

export const HARNESS_CODEX_TURN_PARTS: ReadonlyArray<AgentFixturePart> = [
  { type: "step-start", startedAt: 1_790_795_239_060 },
  {
    type: "reasoning",
    id: "rs_0470b0570a3861e4016abd3bc562bc87d1806c7f9df1058c75",
    text: "**Planning sequential tool calls and commentary**",
    state: "done",
    startedAt: 1_790_795_239_060,
    finishedAt: 1_790_795_239_060,
  },
  {
    type: "tool-apply_patch",
    toolCallId: "call_vUzycYw5S3FtFBttI9EcQMjG",
    state: "output-available",
    input: "*** Begin Patch\n*** Add File: spike-notes.md\n+alpha\n*** End Patch\n",
    output: codexPatchOutput("A"),
    providerExecuted: true,
  },
  {
    type: "dynamic-tool",
    toolName: "fileChange",
    toolCallId: "harness-file-change-1ceBXabnVr2VAhVw",
    state: "output-available",
    input: { event: "create", path: "spike-notes.md" },
    output: { event: "create", path: "spike-notes.md" },
    providerExecuted: true,
  },
  { type: "step-start", startedAt: 1_790_795_239_060 },
  {
    type: "tool-bash",
    toolCallId: "call_IxSBTSgu1txCrap3EQk41p8k",
    state: "output-available",
    input: { command: "/bin/bash -lc 'cat spike-notes.md'" },
    output: { exitCode: 0, output: "alpha\n", status: "completed" },
    providerExecuted: true,
  },
  { type: "step-start", startedAt: 1_790_795_239_060 },
  {
    type: "tool-bash",
    toolCallId: "call_UCFqoCirCikrdvlkgARlGRCy",
    state: "output-available",
    input: { command: "/bin/bash -lc 'uname -a && ls -la'" },
    output: { exitCode: 0, output: CODEX_UNAME_OUTPUT, status: "completed" },
    providerExecuted: true,
  },
  { type: "step-start", startedAt: 1_790_795_239_060 },
  {
    type: "tool-apply_patch",
    toolCallId: "call_oV7NI13rvL7YpT7EJjzB5FeG",
    state: "output-available",
    input: "*** Begin Patch\n*** Update File: spike-notes.md\n@@\n-alpha\n+beta\n*** End Patch\n",
    output: codexPatchOutput("M"),
    providerExecuted: true,
  },
  {
    type: "dynamic-tool",
    toolName: "fileChange",
    toolCallId: "harness-file-change-QOrupEC47KuKtiAp",
    state: "output-available",
    input: { event: "modify", path: "spike-notes.md" },
    output: { event: "modify", path: "spike-notes.md" },
    providerExecuted: true,
  },
  { type: "step-start", startedAt: 1_790_795_239_061 },
  {
    type: "tool-bash",
    toolCallId: "call_0KOKqCSzdcsZu4ThmvMuoHMH",
    state: "output-available",
    input: { command: "/bin/bash -lc 'rg beta .'" },
    output: { exitCode: 0, output: "./spike-notes.md:beta\n", status: "completed" },
    providerExecuted: true,
  },
  { type: "step-start", startedAt: 1_790_795_239_061 },
  {
    type: "text",
    text: "Created, read, listed, edited, and searched `spike-notes.md`.\nFinal contents now contain `beta`, and `rg` found it in `./spike-notes.md`.",
    state: "done",
  },
];

export const HARNESS_CLAUDE_ACTIVITY_PARTS: ReadonlyArray<AgentFixturePart> = [
  { type: "step-start", startedAt: 1_790_795_239_057 },
  {
    type: "tool-bash",
    toolCallId: "toolu_01J5HmMZhwN3F7FgjxQ8Q1Wj",
    state: "output-available",
    input: {
      command: "for i in 1 2 3 4 5 6 7 8; do echo tick $i; sleep 5; done",
      description: "Run background tick loop",
      run_in_background: true,
    },
    output: { ...claudeShellOutput(""), backgroundTaskId: "b92sw9t6q" },
    providerExecuted: true,
  },
  {
    type: "tool-Agent",
    toolCallId: "toolu_01F29zprcFtGYnUJZHkSZbuD",
    state: "output-available",
    input: {
      description: "List files in cwd",
      prompt:
        "List the files in the current directory (/reintersect/sandbox) and report how many there are.",
      subagent_type: "general-purpose",
      run_in_background: true,
    },
    output: {
      isAsync: true,
      status: "async_launched",
      agentId: "a621105fc80f33c9a",
      description: "List files in cwd",
      resolvedModel: "claude-sonnet-5-5",
      prompt:
        "List the files in the current directory (/reintersect/sandbox) and report how many there are.",
      outputFile: `${CLAUDE_TASK_DIRECTORY}/a621105fc80f33c9a.output`,
      canReadOutputFile: true,
    },
    providerExecuted: true,
  },
  { type: "step-start", startedAt: 1_790_795_239_057 },
  {
    type: "tool-read",
    toolCallId: "toolu_01KTAGM8ZRqWjYTyVGSXHR96",
    state: "output-available",
    input: { file_path: `${CLAUDE_TASK_DIRECTORY}/b92sw9t6q.output` },
    output: {
      type: "text",
      file: {
        filePath: `${CLAUDE_TASK_DIRECTORY}/b92sw9t6q.output`,
        content: "tick 1\n",
        numLines: 2,
        startLine: 1,
        totalLines: 2,
      },
    },
    providerExecuted: true,
  },
];

export const HARNESS_PENDING_MULTI_SELECT_PART: AgentFixturePart = {
  type: "tool-multiChoice",
  toolCallId: "call_fixture_question_1",
  state: "input-available",
  input: {
    questions: [
      {
        title: "Which environment should I target?",
        subtitle: "Environment",
        replies: [
          { reply: "Staging", replySubtitle: "Deploy to staging and verify first." },
          { reply: "Production", replySubtitle: "Ship straight to production." },
        ],
      },
      {
        title: "Which checks should run first?",
        subtitle: "Checks",
        multiSelect: true,
        replies: [
          { reply: "Unit tests", replySubtitle: "Run the suites next to the change." },
          { reply: "Type checks", replySubtitle: "Check the packages it touches." },
          { reply: "Browser tests", replySubtitle: "Run the end-to-end specs." },
        ],
      },
    ],
  },
};
