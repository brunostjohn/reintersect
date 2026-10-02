import type { JSONArray } from "@ai-sdk/provider";
import type {
  FixtureProfile,
  FixtureScript,
  FixtureScriptContext,
  FixtureToolResult,
} from "./fixtureHarnessSteps";
import type { MultiChoiceInput } from "./harnessQuestions";
import { codex } from "@ai-sdk/harness-codex";
import { Array, Option } from "effect";
import {
  bearerPlaceholderMatch,
  echoReply,
  emit,
  FIXTURE_LONG_STEP,
  FixtureStep,
  fixtureUsage,
  reasoning,
  streamStart,
} from "./fixtureHarnessSteps";

interface CodexFixtureTool {
  readonly index: number;
  readonly toolName: string;
  readonly nativeName?: string;
  readonly input: FixtureToolResult;
  readonly result: FixtureToolResult;
}

const MULTI_CHOICE_TOOL_NAME = "multiChoice";

const NOTES_PATH = "notes.md";

const SEARCH_QUERY = "Vercel Sandbox network policy";

const PARSER_PATH = "src/parser.ts";

const PLAN_STEPS = ["Read the parser", "Find where tokens are defined", "Summarize the findings"];

const PLAN_UPDATED = "Plan updated";

const STOP = { unified: "stop", raw: "stop" } as const;

const QUESTIONS = {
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
} satisfies MultiChoiceInput;

const callId = ({ turn }: FixtureScriptContext, index: number) => `call_fixture_${turn}_${index}`;

const messageId = ({ turn }: FixtureScriptContext, index: number) => `msg_fixture_${turn}_${index}`;

const reasoningId = ({ turn }: FixtureScriptContext, index: number) =>
  `rs_fixture_${turn}_${index}`;

const toolCall = (context: FixtureScriptContext, tool: CodexFixtureTool) =>
  emit({
    type: "tool-call",
    toolCallId: callId(context, tool.index),
    toolName: tool.toolName,
    nativeName: tool.nativeName,
    input: JSON.stringify(tool.input),
    providerExecuted: true,
  });

const toolResult = (context: FixtureScriptContext, tool: CodexFixtureTool) =>
  emit({
    type: "tool-result",
    toolCallId: callId(context, tool.index),
    toolName: tool.toolName,
    result: tool.result,
  });

const finishStep = emit({
  type: "finish-step",
  finishReason: STOP,
  usage: fixtureUsage(0, 0),
  harnessMetadata: { codex: { inferredStep: true } },
});

const finish = emit({ type: "finish", finishReason: STOP, totalUsage: fixtureUsage(46_565, 342) });

const shell = (command: string) => ({
  toolName: "bash",
  nativeName: "shell",
  input: { command: `/bin/bash -lc '${command}'` },
});

const patched = (marker: string) =>
  `Exit code: 0\nWall time: 0 seconds\nOutput:\nSuccess. Updated the following files:\n${marker} ${NOTES_PATH}\n`;

const commandOutput = (output: string) => ({ exitCode: 0, output, status: "completed" });

const explore = (command: string, commandActions: JSONArray) => ({
  toolName: "bash",
  nativeName: "shell",
  input: { command: `/bin/bash -lc '${command}'`, commandActions },
});

const planned = (statuses: ReadonlyArray<string>) =>
  Array.zipWith(PLAN_STEPS, statuses, (step, status) => ({ step, status }));

const echo: FixtureScript = (context) => [
  streamStart(context),
  ...reasoning(
    reasoningId(context, 1),
    "**Reading the message**\n\nNo Codex CLI is running, so this reply comes from the fixture harness.",
  ),
  FixtureStep.Text({ id: messageId(context, 1), text: echoReply(context.promptText) }),
  finishStep,
  finish,
];

const tools: FixtureScript = (context) => {
  const create = {
    index: 1,
    toolName: "apply_patch",
    input: `*** Begin Patch\n*** Add File: ${NOTES_PATH}\n+alpha\n*** End Patch\n`,
    result: patched("A"),
  };
  const read = { index: 2, ...shell(`cat ${NOTES_PATH}`), result: commandOutput("alpha\n") };
  const update = {
    index: 3,
    toolName: "apply_patch",
    input: `*** Begin Patch\n*** Update File: ${NOTES_PATH}\n@@\n-alpha\n+beta\n*** End Patch\n`,
    result: patched("M"),
  };
  const search = {
    index: 4,
    ...shell("rg beta ."),
    result: commandOutput(`./${NOTES_PATH}:beta\n`),
  };

  return [
    streamStart(context),
    ...reasoning(reasoningId(context, 1), "**Creating the notes file**"),
    toolCall(context, create),
    emit({ type: "file-change", event: "create", path: NOTES_PATH }),
    toolResult(context, create),
    finishStep,
    toolCall(context, read),
    toolResult(context, read),
    finishStep,
    toolCall(context, update),
    emit({ type: "file-change", event: "modify", path: NOTES_PATH }),
    toolResult(context, update),
    finishStep,
    toolCall(context, search),
    toolResult(context, search),
    finishStep,
    FixtureStep.Text({
      id: messageId(context, 1),
      text: "I created `notes.md`, read it back, changed `alpha` to `beta` and confirmed the change with `rg`.",
    }),
    finishStep,
    finish,
  ];
};

const webSearch: FixtureScript = (context) => {
  const search = {
    index: 1,
    toolName: "webSearch",
    nativeName: "web_search",
    input: { query: SEARCH_QUERY },
    result: { type: "search", query: SEARCH_QUERY },
  };

  return [
    streamStart(context),
    ...reasoning(reasoningId(context, 1), "**Searching the web**"),
    toolCall(context, search),
    toolResult(context, search),
    finishStep,
    FixtureStep.Text({
      id: messageId(context, 1),
      text: "Sandboxes allow all outbound traffic by default. A custom policy narrows that to named hosts ([network policies](https://example.com/docs/sandbox/network-policies)).",
    }),
    finishStep,
    finish,
  ];
};

const plan: FixtureScript = (context) => {
  const started = {
    index: 1,
    toolName: "update_plan",
    input: {
      explanation: "Reading before changing anything.",
      plan: planned(["in_progress", "pending", "pending"]),
    },
    result: PLAN_UPDATED,
  };
  const read = {
    index: 2,
    ...explore(`cat ${PARSER_PATH}`, [
      {
        type: "read",
        command: `cat ${PARSER_PATH}`,
        name: "parser.ts",
        path: `/reintersect/sandbox/${PARSER_PATH}`,
      },
    ]),
    result: commandOutput("export const parse = (tokens: Token[]) => tokens;\n"),
  };
  const search = {
    index: 3,
    ...explore('rg -n "type Token" src && ls src', [
      { type: "search", command: 'rg -n "type Token" src', query: "type Token", path: "src" },
      { type: "listFiles", command: "ls src", path: "src" },
    ]),
    result: commandOutput("src/tokens.ts:1:export type Token = string;\nparser.ts\ntokens.ts\n"),
  };
  const finished = {
    index: 4,
    toolName: "update_plan",
    input: { plan: planned(["completed", "completed", "completed"]) },
    result: PLAN_UPDATED,
  };

  return [
    streamStart(context),
    ...reasoning(reasoningId(context, 1), "**Planning the read-through**"),
    toolCall(context, started),
    toolResult(context, started),
    finishStep,
    toolCall(context, read),
    toolResult(context, read),
    finishStep,
    toolCall(context, search),
    toolResult(context, search),
    finishStep,
    toolCall(context, finished),
    toolResult(context, finished),
    finishStep,
    FixtureStep.Text({
      id: messageId(context, 1),
      text: "`parse` takes the tokens defined in `src/tokens.ts`, where `Token` is a string.",
    }),
    finishStep,
    finish,
  ];
};

const question: FixtureScript = (context) => [
  streamStart(context),
  ...reasoning(reasoningId(context, 1), "**Checking the target before deploying**"),
  emit({
    type: "tool-call",
    toolCallId: callId(context, 1),
    toolName: MULTI_CHOICE_TOOL_NAME,
    input: JSON.stringify(QUESTIONS),
    providerExecuted: false,
  }),
  FixtureStep.AwaitAnswer({ toolCallId: callId(context, 1), toolName: MULTI_CHOICE_TOOL_NAME }),
  finishStep,
  FixtureStep.Text({
    id: messageId(context, 1),
    text: "Thanks. I will carry on with those answers.",
  }),
  finishStep,
  finish,
];

const failure: FixtureScript = (context) => [
  streamStart(context),
  FixtureStep.Fail({
    error: "unexpected status 401 Unauthorized: Your authentication token has expired.",
  }),
];

const long: FixtureScript = (context) => {
  const task = {
    index: 1,
    ...shell("sleep 600 && echo finished"),
    result: commandOutput("finished\n"),
  };

  return [
    streamStart(context),
    ...reasoning(reasoningId(context, 1), "**Starting the long task**"),
    toolCall(context, task),
    FixtureStep.AwaitSteer({ timeout: FIXTURE_LONG_STEP }),
    toolResult(context, task),
    finishStep,
    FixtureStep.Text({ id: messageId(context, 1), text: "The long task finished." }),
    finishStep,
    finish,
  ];
};

export const CODEX_FIXTURE_PROFILE = {
  harnessId: "codex",
  builtinTools: codex.builtinTools,
  supportsBuiltinToolApprovals: false,
  scripts: { echo, tools, webSearch, plan, question, failure, long },
  credentialRule: ({ accessToken, headers }) => ({
    match: {
      host: "chatgpt.com",
      path: { startsWith: "/backend-api/codex" },
      headers: bearerPlaceholderMatch,
    },
    transform: { headers: { ...headers, Authorization: `Bearer ${accessToken}` } },
  }),
  resumeData: (nativeSessionId) => ({ threadId: nativeSessionId }),
  compaction: Option.none(),
} satisfies FixtureProfile;
