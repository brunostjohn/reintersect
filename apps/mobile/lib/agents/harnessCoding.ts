import type { CodingPart, HarnessToolSource } from "./types";
import { unwrapShellCommand } from "@reintersect/database/agentTranscript";
import { Array, Option, pipe, Schema } from "effect";
import { harnessFileChanges } from "./harnessPatches";
import { decodedOf } from "./harnessSteps";

const PathInput = Schema.Struct({
  file_path: Schema.optional(Schema.String),
  path: Schema.optional(Schema.String),
  notebook_path: Schema.optional(Schema.String),
});

const PatternInput = Schema.Struct({
  pattern: Schema.String,
  path: Schema.optional(Schema.String),
});

const CommandInput = Schema.Struct({
  command: Schema.String,
  description: Schema.optional(Schema.String),
});

const ClaudeCommandOutput = Schema.Struct({
  interrupted: Schema.Boolean,
  stdout: Schema.optional(Schema.String),
  stderr: Schema.optional(Schema.String),
});

const CodexCommandOutput = Schema.Struct({
  status: Schema.String,
  exitCode: Schema.optional(Schema.NullOr(Schema.Number)),
  output: Schema.optional(Schema.String),
});

const TodoStatus = Schema.Literal("pending", "in_progress", "completed");

const TodoWriteInput = Schema.Struct({
  todos: Schema.Array(
    Schema.Struct({
      content: Schema.String,
      status: TodoStatus,
      activeForm: Schema.optional(Schema.String),
    }),
  ),
});

const PlanInput = Schema.Struct({
  plan: Schema.Array(Schema.Struct({ step: Schema.String, status: TodoStatus })),
});

const TaskListOutput = Schema.Struct({
  tasks: Schema.Array(
    Schema.Struct({
      subject: Schema.String,
      status: Schema.Union(TodoStatus, Schema.Literal("deleted")),
      activeForm: Schema.optional(Schema.String),
    }),
  ),
});

interface CodingPartOptions {
  readonly part: HarnessToolSource;
  readonly tool: string;
  readonly input?: unknown;
  readonly output?: unknown;
}

export const codingPart = ({ part, tool, input, output }: CodingPartOptions): CodingPart => ({
  type: `tool-${tool}`,
  toolCallId: part.toolCallId,
  state: part.state,
  ...(input === undefined ? {} : { input }),
  ...(output === undefined ? {} : { output }),
  ...(part.errorText === undefined ? {} : { errorText: part.errorText }),
});

const settled = (part: HarnessToolSource) =>
  part.state === "output-available" ? part.output : undefined;

export const inputPathOf = (input: unknown) => {
  const fields = decodedOf(PathInput, input);

  return fields?.file_path ?? fields?.path ?? fields?.notebook_path;
};

const pathInput = (input: unknown) => {
  const path = inputPathOf(input);

  return path === undefined ? undefined : { path };
};

export const readFilePart = (part: HarnessToolSource) =>
  codingPart({ part, tool: "ReadFile", input: pathInput(part.input), output: settled(part) });

export const searchFilesPart = (part: HarnessToolSource) =>
  codingPart({
    part,
    tool: "SearchFiles",
    input: decodedOf(PatternInput, part.input),
    output: settled(part),
  });

const CHANGE_TOOLS: Readonly<Record<string, string>> = {
  created: "CreateFile",
  deleted: "DeleteFile",
};

export const fileChangePart = (part: HarnessToolSource) => {
  const changes = harnessFileChanges(part);
  const [only] = changes;
  const tool = changes.length === 1 && only !== undefined ? CHANGE_TOOLS[only.status] : undefined;

  return codingPart({
    part,
    tool: tool ?? "EditFile",
    input: pathInput(part.input),
    output: changes.length === 0 ? undefined : { changes },
  });
};

const joinedOutput = (stdout: string | undefined, stderr: string | undefined) =>
  Array.join(
    Array.filter([stdout ?? "", stderr ?? ""], (stream) => stream.length > 0),
    "\n",
  );

const commandResult = (part: HarnessToolSource) =>
  pipe(
    Option.map(Schema.decodeUnknownOption(ClaudeCommandOutput)(part.output), (output) => ({
      status: output.interrupted ? "cancelled" : "completed",
      output: joinedOutput(output.stdout, output.stderr),
      ...(output.interrupted ? {} : { exitCode: 0 }),
    })),
    Option.orElse(() =>
      Option.map(Schema.decodeUnknownOption(CodexCommandOutput)(part.output), (output) => ({
        status: output.status === "completed" ? "completed" : "failed",
        output: output.output ?? "",
        ...(output.exitCode === null || output.exitCode === undefined
          ? {}
          : { exitCode: output.exitCode }),
      })),
    ),
  );

export const runCommandPart = (part: HarnessToolSource) => {
  const input = decodedOf(CommandInput, part.input);
  const command = input === undefined ? undefined : unwrapShellCommand(input.command);
  const result = part.state === "output-available" ? commandResult(part) : Option.none();

  return codingPart({
    part,
    tool: "RunCommand",
    input: command === undefined ? undefined : { command, description: input?.description },
    output: Option.getOrUndefined(
      Option.map(result, (fields) => ({
        commandId: part.toolCallId,
        command: command ?? "",
        ...fields,
      })),
    ),
  });
};

interface HarnessTodo {
  readonly content: string;
  readonly status: typeof TodoStatus.Type;
  readonly activeForm?: string;
}

const todoPart = (part: HarnessToolSource, todos: readonly HarnessTodo[]) =>
  codingPart({ part, tool: "TodoWrite", input: { todos } });

export const todoWritePart = (part: HarnessToolSource) =>
  Option.map(Schema.decodeUnknownOption(TodoWriteInput)(part.input), ({ todos }) =>
    todoPart(part, todos),
  );

export const planTodoPart = (part: HarnessToolSource) =>
  Option.map(Schema.decodeUnknownOption(PlanInput)(part.input), ({ plan }) =>
    todoPart(
      part,
      Array.map(plan, ({ step, status }) => ({ content: step, status, activeForm: step })),
    ),
  );

export const taskListTodoPart = (part: HarnessToolSource) =>
  pipe(
    Option.liftPredicate(part, ({ state }) => state === "output-available"),
    Option.flatMap(({ output }) => Schema.decodeUnknownOption(TaskListOutput)(output)),
    Option.map(({ tasks }) =>
      todoPart(
        part,
        Array.filterMap(tasks, ({ subject, status, activeForm }) =>
          status === "deleted"
            ? Option.none()
            : Option.some({ content: subject, status, activeForm: activeForm ?? subject }),
        ),
      ),
    ),
  );
