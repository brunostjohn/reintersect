import type { FixtureProfile, FixtureScript } from "./fixtureHarnessSteps";
import type { HarnessQuestionsInput } from "./harnessQuestions";
import { claudeCode } from "@ai-sdk/harness-claude-code";
import { Array, Option } from "effect";
import {
  claudeBackgroundCommand,
  claudeMonitor,
  claudeSubagent,
} from "./fixtureHarnessClaudeActivity";
import {
  claudeBashResult,
  claudeFinish,
  claudeFinishStep,
  claudeMessageStop,
  claudeReasoningId,
  claudeTextId,
  claudeToolCall,
  claudeToolCallId,
  claudeToolResult,
  claudeToolStep,
} from "./fixtureHarnessClaudeParts";
import {
  bearerPlaceholderMatch,
  echoReply,
  emit,
  FIXTURE_LONG_STEP,
  FixtureStep,
  reasoning,
  streamStart,
} from "./fixtureHarnessSteps";
import { HARNESS_QUESTIONS_TOOL_NAME } from "./harnessQuestions";

const NOTES_PATH = "notes.md";

const SEARCH_QUERY = "Vercel Sandbox network policy";

const WORKSPACE_LISTING =
  "Linux fixture 6.18.49 #1 SMP Thu Sep 10 19:46:46 UTC 2026 x86_64 GNU/Linux\ntotal 4\ndrwxr-xr-x  5 reintersect reintersect 100 Sep 30 16:40 .\ndrwxr-xr-x  4 reintersect reintersect  40 Sep 22 21:43 .reintersect\ndrwxr-xr-x  2 reintersect reintersect   6 Sep 22 19:59 repositories\n-rw-r--r--  1 reintersect reintersect   6 Sep 30 16:40 notes.md";

const COMPACTION_SUMMARY =
  "<analysis>\nThe member asked for a short task and it is done. No files are open.\n</analysis>\n\n<summary>\nThe member is working in the fixture workspace. Nothing is pending.\n</summary>";

const COMPACTION_PART = {
  type: "compaction",
  trigger: "manual",
  summary: COMPACTION_SUMMARY,
  tokensBefore: 17_017,
  tokensAfter: 1273,
} as const;

const QUESTIONS = {
  allowPartialAnswers: true,
  questions: [
    {
      id: "question-1",
      question: "Which environment should I target?",
      header: "Environment",
      options: [
        { id: "option-1", label: "Staging", description: "Deploy to staging and verify first." },
        { id: "option-2", label: "Production", description: "Ship straight to production." },
      ],
      allowMultiple: false,
      allowFreeForm: true,
    },
    {
      id: "question-2",
      question: "Which checks should run first?",
      header: "Checks",
      options: [
        { id: "option-1", label: "Unit tests", description: "Run the suites next to the change." },
        { id: "option-2", label: "Type checks", description: "Check the packages it touches." },
        { id: "option-3", label: "Browser tests", description: "Run the end-to-end specs." },
      ],
      allowMultiple: true,
      allowFreeForm: true,
    },
  ],
} satisfies HarnessQuestionsInput;

const NATIVE_QUESTIONS = {
  questions: Array.map(QUESTIONS.questions, ({ question, header, options, allowMultiple }) => ({
    question,
    header,
    options: Array.map(options, ({ label, description }) => ({ label, description })),
    multiSelect: allowMultiple,
  })),
};

const echo: FixtureScript = (context) => [
  streamStart(context),
  ...reasoning(
    claudeReasoningId(context, 1),
    "Reading the message. No Claude Code CLI is running, so this reply comes from the fixture harness.",
  ),
  FixtureStep.Text({ id: claudeTextId(context, 1), text: echoReply(context.promptText) }),
  claudeMessageStop(context, "echo"),
  claudeFinishStep(16_935, 89),
  claudeFinish(context),
];

const tools: FixtureScript = (context) => [
  streamStart(context),
  ...claudeToolStep(context, {
    index: 1,
    toolName: "write",
    nativeName: "Write",
    input: { file_path: NOTES_PATH, content: "alpha\n" },
    result: {
      type: "create",
      filePath: NOTES_PATH,
      content: "alpha\n",
      structuredPatch: [],
      originalFile: null,
      userModified: false,
    },
    streamed: true,
  }),
  ...reasoning(
    claudeReasoningId(context, 1),
    "The write succeeded. The member asked me to read it back, so I will.",
  ),
  ...claudeToolStep(context, {
    index: 2,
    toolName: "read",
    nativeName: "Read",
    input: { file_path: NOTES_PATH },
    result: {
      type: "text",
      file: { filePath: NOTES_PATH, content: "alpha\n", numLines: 2, startLine: 1, totalLines: 2 },
    },
    streamed: true,
  }),
  ...claudeToolStep(context, {
    index: 3,
    toolName: "bash",
    nativeName: "Bash",
    input: { command: "uname -a && ls -la", description: "Show system info and list directory" },
    result: claudeBashResult(WORKSPACE_LISTING),
    streamed: true,
  }),
  ...claudeToolStep(context, {
    index: 4,
    toolName: "edit",
    nativeName: "Edit",
    input: { file_path: NOTES_PATH, old_string: "alpha", new_string: "beta", replace_all: false },
    result: {
      filePath: NOTES_PATH,
      oldString: "alpha",
      newString: "beta",
      originalFile: "alpha\n",
      structuredPatch: [
        { oldStart: 1, oldLines: 1, newStart: 1, newLines: 1, lines: ["-alpha", "+beta"] },
      ],
      userModified: false,
      replaceAll: false,
    },
    streamed: true,
  }),
  FixtureStep.Text({
    id: claudeTextId(context, 1),
    text: "I wrote `notes.md`, read it back, listed the workspace and changed `alpha` to `beta`.",
  }),
  claudeMessageStop(context, "summary"),
  claudeFinishStep(24_637, 94),
  claudeFinish(context),
];

const webSearch: FixtureScript = (context) => [
  streamStart(context),
  ...claudeToolStep(context, {
    index: 1,
    toolName: "webSearch",
    nativeName: "WebSearch",
    input: { query: SEARCH_QUERY },
    result: {
      query: SEARCH_QUERY,
      results: [
        {
          tool_use_id: `srvtoolu_fixture_${context.turn}`,
          content: [
            {
              title: "Network policies for sandboxes",
              url: "https://example.com/docs/sandbox/network-policies",
            },
            {
              title: "Adding credentials outside the sandbox",
              url: "https://example.com/blog/sandbox-credentials",
            },
          ],
        },
        "Sandboxes allow all outbound traffic by default. A custom policy lists the allowed hosts.",
      ],
      durationSeconds: 2.4,
    },
    streamed: true,
  }),
  FixtureStep.Text({
    id: claudeTextId(context, 1),
    text: "Sandboxes allow all outbound traffic by default. A custom policy narrows that to named hosts ([network policies](https://example.com/docs/sandbox/network-policies)).",
  }),
  claudeMessageStop(context, "summary"),
  claudeFinishStep(18_081, 117),
  claudeFinish(context),
];

const askQuestions: FixtureScript = (context) => [
  streamStart(context),
  emit({
    type: "tool-call",
    toolCallId: claudeToolCallId(context, 1),
    toolName: HARNESS_QUESTIONS_TOOL_NAME,
    nativeName: "AskUserQuestion",
    input: JSON.stringify(QUESTIONS),
    providerExecuted: false,
    providerMetadata: { "claude-code": { nativeRequest: NATIVE_QUESTIONS } },
  }),
  FixtureStep.AwaitAnswer({
    toolCallId: claudeToolCallId(context, 1),
    toolName: HARNESS_QUESTIONS_TOOL_NAME,
  }),
  claudeFinishStep(16_992, 2),
  FixtureStep.Text({
    id: claudeTextId(context, 1),
    text: "Thanks. I will carry on with those answers.",
  }),
  claudeMessageStop(context, "summary"),
  claudeFinishStep(18_081, 117),
  claudeFinish(context),
];

const compaction: FixtureScript = (context) => [
  streamStart(context),
  emit(COMPACTION_PART),
  claudeFinish(context),
];

const failure: FixtureScript = (context) => [
  streamStart(context),
  FixtureStep.Fail({ error: "HTTP 401: authentication_failed" }),
];

const LONG_TASK = {
  index: 1,
  toolName: "bash",
  nativeName: "Bash",
  input: { command: "sleep 600 && echo finished", description: "Run the long task" },
  result: claudeBashResult("finished"),
  streamed: true,
};

const long: FixtureScript = (context) => [
  streamStart(context),
  ...reasoning(
    claudeReasoningId(context, 1),
    "Starting the long task. It takes a while, so the member can stop or steer it.",
  ),
  ...claudeToolCall(context, LONG_TASK),
  claudeMessageStop(context, "long"),
  FixtureStep.AwaitSteer({ timeout: FIXTURE_LONG_STEP }),
  claudeToolResult(context, LONG_TASK),
  claudeFinishStep(17_226, 83),
  FixtureStep.Text({ id: claudeTextId(context, 1), text: "The long task finished." }),
  claudeMessageStop(context, "summary"),
  claudeFinishStep(18_081, 117),
  claudeFinish(context),
];

export const CLAUDE_FIXTURE_PROFILE = {
  harnessId: "claude-code",
  builtinTools: claudeCode.builtinTools,
  supportsBuiltinToolApprovals: true,
  scripts: {
    echo,
    tools,
    webSearch,
    question: askQuestions,
    subagent: claudeSubagent,
    monitor: claudeMonitor,
    background: claudeBackgroundCommand,
    compaction,
    failure,
    long,
  },
  credentialRule: ({ accessToken }) => ({
    match: { host: "api.anthropic.com", headers: bearerPlaceholderMatch },
    transform: { headers: { Authorization: `Bearer ${accessToken}` } },
  }),
  resumeData: (nativeSessionId) => ({ claudeSessionId: nativeSessionId }),
  compaction: Option.some(COMPACTION_PART),
} satisfies FixtureProfile;
