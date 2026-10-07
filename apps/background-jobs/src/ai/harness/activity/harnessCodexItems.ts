import type { CodexItemOf, CodexThreadItem, CommandAction } from "./harnessCodexItemSchema";
import type { SubagentPart, SubagentToolCall, ToolOutcome } from "./types";
import { mainAgentMessagePart } from "@reintersect/database/agentTranscript";
import { Array, Match, Option, pipe, Record, Schema, String } from "effect";
import { CODEX_IN_PROGRESS } from "./harnessCodexItemSchema";
import { INPUT_AVAILABLE, toolPart } from "./harnessSubagentTools";

const SUBAGENT_DESCRIPTION_LENGTH = 80;

const TextInput = Schema.Struct({ type: Schema.Literal("text", "inputText"), text: Schema.String });

const JsonStructure = Schema.parseJson(
  Schema.Union(
    Schema.Record({ key: Schema.String, value: Schema.Unknown }),
    Schema.Array(Schema.Unknown),
  ),
);

const COLLAB_TOOL_NAMES: Record.ReadonlyRecord<string, string> = {
  spawnAgent: "Agent",
  sendInput: "send_input",
  wait: "wait_agent",
  closeAgent: "close_agent",
  resumeAgent: "resume_agent",
};

const FINAL_AGENT_STATUSES: ReadonlySet<string> = new Set([
  "completed",
  "errored",
  "interrupted",
  "shutdown",
  "notFound",
]);

const FILE_CHANGE_EVENTS: Record.ReadonlyRecord<string, string> = {
  add: "create",
  delete: "delete",
  update: "modify",
};

const ACTION_TYPES: ReadonlySet<string> = new Set(["read", "listFiles", "search"]);

const presentFields = (fields: Record.ReadonlyRecord<string, string | null | undefined>) =>
  Record.filterMap(fields, Option.fromNullable);

const outcomeOf = (status: string, output: unknown): ToolOutcome =>
  status === CODEX_IN_PROGRESS ? INPUT_AVAILABLE : { state: "output-available", output };

const providerTool = (call: Omit<SubagentToolCall, "dynamic" | "providerExecuted">) => ({
  ...call,
  dynamic: false,
  providerExecuted: true,
});

const describeSubagent = (prompt: string) =>
  pipe(
    Array.head(String.split(String.trim(prompt), "\n")),
    Option.map(String.trim),
    Option.filter(String.isNonEmpty),
    Option.map((line) =>
      line.length > SUBAGENT_DESCRIPTION_LENGTH
        ? `${line.slice(0, SUBAGENT_DESCRIPTION_LENGTH - 1)}…`
        : line,
    ),
  );

const commandActionOf = ({ type, command, ...fields }: typeof CommandAction.Type) =>
  ACTION_TYPES.has(type)
    ? { type, command, ...presentFields(fields) }
    : { type: "unknown", command };

const contentText = (content: ReadonlyArray<unknown>) =>
  Array.filterMap(content, (entry) => Schema.decodeUnknownOption(TextInput)(entry))
    .map(({ text }) => text)
    .join("\n\n");

const collabParts = (item: CodexItemOf<"collabAgentToolCall">) => {
  const { tool, prompt, receiverThreadIds, agentsStates } = item;
  const target = Option.match(Array.head(receiverThreadIds), {
    onNone: () => ({}),
    onSome: (id) => ({ target: id }),
  });
  const agents = Record.collect(agentsStates, (agentId, { status, message }) => ({
    agentId,
    status,
    ...presentFields({ message }),
  }));
  const input = Match.value(tool).pipe(
    Match.when("spawnAgent", () => ({
      ...Option.match(describeSubagent(prompt ?? ""), {
        onNone: () => ({}),
        onSome: (description) => ({ description }),
      }),
      prompt: prompt ?? "",
      ...presentFields({
        model: item.model || null,
        reasoningEffort: item.reasoningEffort || null,
      }),
    })),
    Match.when("sendInput", () => ({ ...target, message: prompt ?? "" })),
    Match.when("wait", () => ({ targets: receiverThreadIds })),
    Match.orElse(() => target),
  );
  const output = Match.value(tool).pipe(
    Match.when("spawnAgent", () => ({
      status: "async_launched",
      isAsync: true,
      ...Option.match(Array.head(receiverThreadIds), {
        onNone: () => ({}),
        onSome: (agentId) => ({ agentId }),
      }),
    })),
    Match.when("wait", () => ({
      timedOut: !Array.some(agents, ({ status }) => FINAL_AGENT_STATUSES.has(status)),
      agents,
    })),
    Match.orElse(() => ({ agents })),
  );

  return Option.match(Record.get(COLLAB_TOOL_NAMES, tool), {
    onNone: (): ReadonlyArray<SubagentPart> => [],
    onSome: (toolName) => [
      toolPart(
        providerTool({ toolCallId: item.id, toolName, input }),
        outcomeOf(item.status, output),
      ),
    ],
  });
};

const dynamicToolOutcome = (item: CodexItemOf<"dynamicToolCall">): ToolOutcome => {
  const text = contentText(item.contentItems ?? []);

  if (item.status === CODEX_IN_PROGRESS) return INPUT_AVAILABLE;
  if (item.success === false) return { state: "output-error", errorText: text };

  return {
    state: "output-available",
    output: Option.getOrElse(Schema.decodeUnknownOption(JsonStructure)(text), (): unknown => text),
  };
};

export const isMainAgentItem = (item: CodexThreadItem) => item.type === "userMessage";

export const codexItemParts = (
  item: CodexThreadItem,
  settled: boolean,
): ReadonlyArray<SubagentPart> =>
  Match.value(item).pipe(
    Match.withReturnType<ReadonlyArray<SubagentPart>>(),
    Match.discriminatorsExhaustive("type")({
      userMessage: ({ content }) => {
        const text = contentText(content);

        return String.isEmpty(text) ? [] : [mainAgentMessagePart(text)];
      },
      agentMessage: ({ text }) =>
        String.isEmpty(text) ? [] : [{ type: "text", text, state: "done" }],
      reasoning: ({ summary, content }) => {
        const text = summary.join("\n\n") || content.join("\n\n");

        return String.isEmpty(text) ? [] : [{ type: "reasoning", text, state: "done" }];
      },
      commandExecution: ({ id, command, commandActions, status, exitCode, aggregatedOutput }) => {
        const actions = Array.map(commandActions, commandActionOf);
        const input = { command, ...(actions.length > 0 ? { commandActions: actions } : {}) };

        return [
          toolPart(
            providerTool({ toolCallId: id, toolName: "bash", input }),
            outcomeOf(status, {
              exitCode: exitCode ?? null,
              output: aggregatedOutput ?? "",
              status: status === "completed" ? "completed" : "failed",
            }),
          ),
        ];
      },
      fileChange: ({ id, status, changes }) =>
        status === CODEX_IN_PROGRESS
          ? []
          : Array.filterMap(changes, ({ path, kind }, index) =>
              Option.map(Record.get(FILE_CHANGE_EVENTS, kind.type), (event) =>
                toolPart(
                  {
                    toolCallId: `${id}-${index}`,
                    toolName: "fileChange",
                    dynamic: true,
                    providerExecuted: true,
                    input: { event, path },
                  },
                  { state: "output-available", output: { event, path } },
                ),
              ),
            ),
      mcpToolCall: (call) => [
        toolPart(
          {
            toolCallId: call.id,
            toolName: String.isEmpty(call.server) ? call.tool : `mcp__${call.server}__${call.tool}`,
            dynamic: true,
            providerExecuted: true,
            input: call.arguments ?? {},
          },
          outcomeOf(
            call.status,
            call.result?.structuredContent ??
              call.result?.content ??
              (call.error == null ? null : { error: call.error.message }),
          ),
        ),
      ],
      dynamicToolCall: (call) => [
        toolPart(
          {
            toolCallId: call.id,
            toolName: call.tool,
            dynamic: false,
            providerExecuted: false,
            input: call.arguments ?? {},
          },
          dynamicToolOutcome(call),
        ),
      ],
      webSearch: ({ id, query, results, action }) => [
        toolPart(
          providerTool({ toolCallId: id, toolName: "webSearch", input: { query } }),
          settled
            ? { state: "output-available", output: results ?? action ?? null }
            : INPUT_AVAILABLE,
        ),
      ],
      collabAgentToolCall: collabParts,
    }),
  );
