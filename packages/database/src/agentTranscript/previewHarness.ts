import type { HarnessChainToolName } from "#agentTranscript/harnessTools";
import type {
  TranscriptPreviewDecoder,
  TranscriptToolPayload,
  TranscriptToolPayloadSource,
} from "#agentTranscript/types";
import { Array, Match, Option, Predicate, pipe, Record, Schema } from "effect";
import {
  OptionalFlag,
  OptionalNumber,
  OptionalText,
  omitted,
  PREVIEW_COMMAND_MAX_LENGTH,
  PreviewText,
  slimPayload,
  truncatePreviewText,
} from "#agentTranscript/previewFields";
import { HARNESS_FILE_PAYLOADS } from "#agentTranscript/previewHarnessFiles";
import { unwrapShellCommand } from "#agentTranscript/shellCommand";

const SOURCE_DEPTH_LIMIT = 4;

const SOURCE_URL_MAX_LENGTH = 2048;

const WEB_SEARCH_SOURCE_PREVIEW_LIMIT = 10;

const TASK_PREVIEW_LIMIT = 20;

const NullableText = Schema.optional(Schema.NullOr(PreviewText));

const CommandInput = Schema.Struct({
  command: Schema.String,
  description: OptionalText,
  run_in_background: OptionalFlag,
  commandActions: Schema.optional(Schema.Unknown),
});

const CommandActions = Schema.Array(
  Schema.Struct({
    type: PreviewText,
    command: PreviewText,
    name: NullableText,
    path: NullableText,
    query: NullableText,
  }),
);

const CommandOutput = Schema.Struct({
  exitCode: Schema.optional(Schema.NullOr(Schema.Number)),
  status: OptionalText,
  interrupted: OptionalFlag,
  isImage: OptionalFlag,
  backgroundTaskId: OptionalText,
});

const ReadInput = Schema.Struct({
  file_path: OptionalText,
  path: OptionalText,
  offset: OptionalNumber,
  limit: OptionalNumber,
});

const ReadOutput = Schema.Struct({
  type: OptionalText,
  file: Schema.optional(
    Schema.Struct({
      filePath: OptionalText,
      numLines: OptionalNumber,
      startLine: OptionalNumber,
      totalLines: OptionalNumber,
    }),
  ),
});

const SearchInput = Schema.Struct({
  pattern: OptionalText,
  path: OptionalText,
  glob: OptionalText,
});

const SearchOutput = Schema.Struct({
  numFiles: OptionalNumber,
  numLines: OptionalNumber,
  mode: OptionalText,
});

const WebSearchInput = Schema.Struct({ query: OptionalText });

const WebSearchOutput = Schema.Struct({ type: OptionalText, query: OptionalText });

const SearchSource = Schema.Struct({ url: Schema.String, title: Schema.optional(Schema.String) });

const WebFetchInput = Schema.Struct({ url: OptionalText, prompt: OptionalText });

const SubagentInput = Schema.Struct({
  description: OptionalText,
  subagent_type: OptionalText,
  run_in_background: OptionalFlag,
});

const SubagentOutput = Schema.Struct({
  status: OptionalText,
  isAsync: OptionalFlag,
  agentId: OptionalText,
});

const PlanUpdateInput = Schema.Struct({
  explanation: OptionalText,
  plan: Schema.optional(Schema.Array(Schema.Struct({ step: OptionalText, status: OptionalText }))),
});

const TaskListOutput = Schema.Struct({
  tasks: Schema.Array(
    Schema.Struct({ subject: OptionalText, status: OptionalText, activeForm: OptionalText }),
  ),
});

const PlanText = Schema.Struct({ plan: OptionalText });

const SkillInput = Schema.Struct({ skill: OptionalText });

const MonitorInput = Schema.Struct({
  description: OptionalText,
  command: OptionalText,
  ws: Schema.optional(Schema.Struct({ url: OptionalText })),
});

const commandActionsOf = (command: string, actions: unknown) =>
  command.length < PREVIEW_COMMAND_MAX_LENGTH
    ? Option.match(Schema.decodeUnknownOption(CommandActions)(actions), {
        onNone: () => ({}),
        onSome: (commandActions) => ({ commandActions }),
      })
    : {};

const commandInput: TranscriptPreviewDecoder = (input) =>
  Option.map(
    Schema.decodeUnknownOption(CommandInput)(input),
    ({ command, commandActions, ...fields }) => {
      const unwrapped = unwrapShellCommand(command);

      return {
        command: truncatePreviewText(unwrapped),
        ...fields,
        ...commandActionsOf(unwrapped, commandActions),
      };
    },
  );

const childrenOf = (value: unknown) =>
  Match.value(value).pipe(
    Match.when(Array.isArray, (items): ReadonlyArray<unknown> => items),
    Match.when(Predicate.isRecord, (record) => Record.values(record)),
    Match.orElse((): ReadonlyArray<unknown> => []),
  );

const sourcesIn = (value: unknown, depth: number): ReadonlyArray<typeof SearchSource.Type> =>
  Option.match(Schema.decodeUnknownOption(SearchSource)(value), {
    onSome: (source) => [source],
    onNone: () =>
      depth >= SOURCE_DEPTH_LIMIT
        ? []
        : Array.flatMap(childrenOf(value), (child) => sourcesIn(child, depth + 1)),
  });

const webSearchOutput: TranscriptPreviewDecoder = (output) => {
  const sources = pipe(
    sourcesIn(output, 0),
    Array.filter(({ url }) => url.length <= SOURCE_URL_MAX_LENGTH),
    Array.dedupeWith((left, right) => left.url === right.url),
  );

  return Option.some({
    ...Option.getOrElse(Schema.decodeUnknownOption(WebSearchOutput)(output), () => ({})),
    sources: Array.map(Array.take(sources, WEB_SEARCH_SOURCE_PREVIEW_LIMIT), ({ url, title }) => ({
      url,
      ...(title === undefined ? {} : { title: truncatePreviewText(title) }),
    })),
    ...(sources.length > WEB_SEARCH_SOURCE_PREVIEW_LIMIT ? { sourcesTruncated: true } : {}),
  });
};

const taskListOutput: TranscriptPreviewDecoder = (output) =>
  Option.map(Schema.decodeUnknownOption(TaskListOutput)(output), ({ tasks }) => ({
    tasks: Array.take(tasks, TASK_PREVIEW_LIMIT),
    ...(tasks.length > TASK_PREVIEW_LIMIT ? { tasksTruncated: true } : {}),
  }));

const readPayload = slimPayload(
  Schema.decodeUnknownOption(ReadInput),
  Schema.decodeUnknownOption(ReadOutput),
);

const searchPayload = slimPayload(
  Schema.decodeUnknownOption(SearchInput),
  Schema.decodeUnknownOption(SearchOutput),
);

const subagentPayload = slimPayload(
  Schema.decodeUnknownOption(SubagentInput),
  Schema.decodeUnknownOption(SubagentOutput),
);

const taskListPayload = slimPayload(omitted, taskListOutput);

const HARNESS_PAYLOADS: Record.ReadonlyRecord<
  string,
  (source: TranscriptToolPayloadSource) => TranscriptToolPayload
> = {
  bash: slimPayload(commandInput, Schema.decodeUnknownOption(CommandOutput)),
  read: readPayload,
  view_image: readPayload,
  glob: searchPayload,
  grep: searchPayload,
  ...HARNESS_FILE_PAYLOADS,
  webSearch: slimPayload(Schema.decodeUnknownOption(WebSearchInput), webSearchOutput),
  WebFetch: slimPayload(Schema.decodeUnknownOption(WebFetchInput), omitted),
  Agent: subagentPayload,
  Task: subagentPayload,
  update_plan: slimPayload(Schema.decodeUnknownOption(PlanUpdateInput), omitted),
  TaskList: taskListPayload,
  TaskCreate: taskListPayload,
  TaskGet: taskListPayload,
  TaskUpdate: taskListPayload,
  ExitPlanMode: slimPayload(
    Schema.decodeUnknownOption(PlanText),
    Schema.decodeUnknownOption(PlanText),
  ),
  Skill: slimPayload(Schema.decodeUnknownOption(SkillInput), omitted),
  Monitor: slimPayload(Schema.decodeUnknownOption(MonitorInput), omitted),
} satisfies Partial<
  Record<
    HarnessChainToolName | keyof typeof HARNESS_FILE_PAYLOADS,
    (source: TranscriptToolPayloadSource) => TranscriptToolPayload
  >
>;

export interface HarnessToolPayloadOptions {
  name: string;
  source: TranscriptToolPayloadSource;
}

export const harnessToolPayload = ({ name, source }: HarnessToolPayloadOptions) =>
  Option.map(Record.get(HARNESS_PAYLOADS, name), (payload) => payload(source));
