import type { CodingToolName, RetiredCodingToolName } from "#agentTranscript/codingToolNames";
import type { TranscriptPreviewDecoder, TranscriptToolPayloadSource } from "#agentTranscript/types";
import { Array, Option, pipe, Record, Schema } from "effect";
import {
  OptionalFlag,
  OptionalNumber,
  OptionalText,
  omitted,
  PreviewCount,
  PreviewText,
  slimPayload,
  truncatePreviewText,
} from "#agentTranscript/previewFields";
import { GIT_OUTPUTS } from "#agentTranscript/previewGit";

const ERROR_FIELD_MAX_LENGTH = 160;

const CodingInput = Schema.Struct({
  path: OptionalText,
  filePath: OptionalText,
  query: OptionalText,
  pattern: OptionalText,
  command: OptionalText,
  cwd: OptionalText,
  url: OptionalText,
  key: OptionalText,
  element: OptionalText,
  startElement: OptionalText,
  endElement: OptionalText,
  text: OptionalText,
  until: OptionalText,
  level: OptionalText,
  filter: OptionalText,
  part: OptionalText,
  action: OptionalText,
  colorScheme: OptionalText,
  media: OptionalText,
  reducedMotion: OptionalText,
  forcedColors: OptionalText,
  contrast: OptionalText,
  seconds: OptionalNumber,
  index: OptionalNumber,
  width: OptionalNumber,
  height: OptionalNumber,
  doubleClick: OptionalFlag,
  fullPage: OptionalFlag,
  accept: OptionalFlag,
  fields: Schema.optional(PreviewCount),
});

const CommandOutput = Schema.Struct({
  commandId: PreviewText,
  command: PreviewText,
  cwd: OptionalText,
  status: PreviewText,
  startedAt: PreviewText,
  finishedAt: OptionalText,
  exitCode: OptionalNumber,
  modelOutputTruncated: OptionalFlag,
});

const FileChangeOutput = Schema.Struct({
  operation: OptionalText,
  summary: PreviewText,
  changes: Schema.Array(
    Schema.Struct({
      path: PreviewText,
      previousPath: OptionalText,
      status: PreviewText,
      additions: Schema.Number,
      deletions: Schema.Number,
      binary: Schema.Boolean,
      patch: Schema.String,
    }),
  ),
});

const ReadFileOutput = Schema.Struct({
  path: OptionalText,
  totalLines: OptionalNumber,
  truncated: OptionalFlag,
});

const OpenedRepositoryOutput = Schema.Struct({
  repositoryId: PreviewText,
  fullName: PreviewText,
  branch: OptionalText,
  setup: Schema.optional(
    Schema.Struct({
      taskId: PreviewText,
      state: PreviewText,
      durationMilliseconds: OptionalNumber,
      steps: Schema.Array(
        Schema.Struct({
          command: PreviewText,
          state: OptionalText,
          durationMilliseconds: OptionalNumber,
        }),
      ),
      warnings: Schema.Array(PreviewText),
    }),
  ),
});

const TasksOutput = Schema.Struct({ allDone: Schema.Boolean, tasks: PreviewCount });

const PreviewsOutput = Schema.Struct({ previews: PreviewCount });

const FilesOutput = Schema.Struct({ files: PreviewCount });

const PageOutput = Schema.Struct({ url: OptionalText });

const CountOutput = Schema.Struct({ count: OptionalNumber });

const TabsOutput = Schema.Struct({
  tabs: Schema.optional(Schema.Union(Schema.Number, PreviewCount)),
});

const StructuredToolError = Schema.parseJson(
  Schema.Struct({
    error: Schema.Struct({
      code: Schema.String,
      message: Schema.String,
      path: Schema.optional(Schema.String),
    }),
  }),
);

const fileChangeOutput: TranscriptPreviewDecoder = (output) =>
  Option.map(Schema.decodeUnknownOption(FileChangeOutput)(output), ({ changes, ...fields }) => ({
    ...fields,
    changes: Array.map(changes, ({ patch, ...change }) => ({
      ...change,
      hasHunks: patch.includes("@@"),
    })),
  }));

const CODING_OUTPUTS: Record.ReadonlyRecord<string, TranscriptPreviewDecoder> = {
  RunCommand: Schema.decodeUnknownOption(CommandOutput),
  StartCommand: Schema.decodeUnknownOption(CommandOutput),
  RunCode: Schema.decodeUnknownOption(CommandOutput),
  EditFile: fileChangeOutput,
  CreateFile: fileChangeOutput,
  DeleteFile: fileChangeOutput,
  ReadFile: Schema.decodeUnknownOption(ReadFileOutput),
  OpenRepository: Schema.decodeUnknownOption(OpenedRepositoryOutput),
  ...GIT_OUTPUTS,
  AwaitTasks: Schema.decodeUnknownOption(TasksOutput),
  StartPreview: Schema.decodeUnknownOption(PreviewsOutput),
  PublishFiles: Schema.decodeUnknownOption(FilesOutput),
  BrowserScreenshot: Schema.decodeUnknownOption(FilesOutput),
  CaptureScreenshot: Schema.decodeUnknownOption(FilesOutput),
  BrowserNavigate: Schema.decodeUnknownOption(PageOutput),
  BrowserOpenPreview: Schema.decodeUnknownOption(PageOutput),
  BrowserNavigateBack: Schema.decodeUnknownOption(PageOutput),
  BrowserFind: Schema.decodeUnknownOption(CountOutput),
  BrowserConsoleMessages: Schema.decodeUnknownOption(CountOutput),
  BrowserNetworkRequests: Schema.decodeUnknownOption(CountOutput),
  BrowserTabs: Schema.decodeUnknownOption(TabsOutput),
  BrowserClose: Schema.decodeUnknownOption(TabsOutput),
} satisfies Partial<
  Record.ReadonlyRecord<CodingToolName | RetiredCodingToolName, TranscriptPreviewDecoder>
>;

const codingErrorText = (errorText: string) =>
  pipe(
    Schema.decodeUnknownOption(StructuredToolError)(
      errorText.slice(errorText.indexOf("{"), errorText.lastIndexOf("}") + 1),
    ),
    Option.map(({ error }) =>
      JSON.stringify({
        error: {
          code: truncatePreviewText(error.code, ERROR_FIELD_MAX_LENGTH),
          message: truncatePreviewText(error.message, ERROR_FIELD_MAX_LENGTH),
          ...(error.path === undefined
            ? {}
            : { path: truncatePreviewText(error.path, ERROR_FIELD_MAX_LENGTH) }),
        },
      }),
    ),
    Option.getOrElse(() => truncatePreviewText(errorText)),
  );

export interface CodingToolPayloadOptions {
  name: string;
  source: TranscriptToolPayloadSource;
}

export const codingToolPayload = ({ name, source }: CodingToolPayloadOptions) => {
  const output = Option.getOrElse(Record.get(CODING_OUTPUTS, name), () => omitted);

  return {
    ...slimPayload(Schema.decodeUnknownOption(CodingInput), output)(source),
    ...(source.errorText === undefined ? {} : { errorText: codingErrorText(source.errorText) }),
  };
};
