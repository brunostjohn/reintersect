import type { TranscriptToolPayload, TranscriptToolPayloadSource } from "#agentTranscript/types";
import { Array, Option, pipe, Record, Schema } from "effect";
import {
  OptionalNumber,
  OptionalText,
  omitted,
  PreviewCount,
  PreviewText,
  slimPayload,
} from "#agentTranscript/previewFields";
import { isWebSearchSlug, webSearchSourcesOf } from "#agentTranscript/webSearch";

const TodoInput = Schema.Struct({
  id: OptionalText,
  title: OptionalText,
  status: OptionalText,
  todos: Schema.optional(
    Schema.Array(
      Schema.Struct({
        id: OptionalText,
        status: OptionalText,
        title: OptionalText,
        content: OptionalText,
        activeForm: OptionalText,
      }),
    ),
  ),
});

const TodoOutput = Schema.Struct({
  todos: Schema.optional(
    Schema.Array(Schema.Struct({ id: OptionalText, title: OptionalText, status: OptionalText })),
  ),
});

const PendingMultiChoiceInput = Schema.Struct({
  questions: Schema.Array(
    Schema.Struct({
      title: Schema.String,
      subtitle: Schema.optional(Schema.String),
      multiSelect: Schema.optional(Schema.Boolean),
      replies: Schema.Array(
        Schema.Struct({
          reply: Schema.String,
          replySubtitle: Schema.optional(Schema.String),
          recommended: Schema.optional(Schema.Boolean),
        }),
      ),
    }),
  ),
});

const MultiChoiceInput = Schema.Struct({ questions: Schema.optional(PreviewCount) });

const ConnectionInput = Schema.Struct({ toolkitSlug: OptionalText, purpose: OptionalText });

const ConnectionOutput = Schema.Struct({
  toolkitSlug: PreviewText,
  outcome: PreviewText,
  reason: OptionalText,
});

const SearchToolsInput = Schema.Struct({
  queries: Schema.optional(Schema.Array(Schema.Struct({ use_case: OptionalText }))),
});

const WorkbenchInput = Schema.Struct({ thought: OptionalText });

const ExecuteTool = Schema.Struct({
  tool_slug: OptionalText,
  arguments: Schema.optional(Schema.Unknown),
});

const ExecuteInput = Schema.Struct({ tools: Schema.Array(ExecuteTool) });

const ExecuteOutput = Schema.Struct({
  data: Schema.Struct({
    results: Schema.Array(
      Schema.Struct({ index: Schema.Number, response: Schema.optional(Schema.Unknown) }),
    ),
  }),
});

const WebSearchArguments = Schema.Struct({ query: PreviewText });

const CitedSource = Schema.Struct({
  url: Schema.String,
  title: OptionalText,
  publishedDate: OptionalText,
});

const AssetInput = Schema.Struct({ assetId: OptionalText, query: OptionalText });

const ViewAssetOutput = Schema.Struct({
  fileName: PreviewText,
  delivery: OptionalText,
  pageCount: OptionalNumber,
  range: Schema.optional(
    Schema.Struct({
      kind: PreviewText,
      from: Schema.Number,
      to: Schema.Number,
      label: OptionalText,
      rows: Schema.optional(Schema.Struct({ from: Schema.Number, to: Schema.Number })),
    }),
  ),
  video: Schema.optional(
    Schema.Struct({ fromMs: Schema.Number, toMs: OptionalNumber, durationMs: OptionalNumber }),
  ),
});

const FindInAssetOutput = Schema.Struct({ fileName: PreviewText, results: PreviewCount });

const RenderAssetPageOutput = Schema.Struct({
  fileName: PreviewText,
  page: Schema.Number,
  pageCount: OptionalNumber,
  delivery: OptionalText,
});

const LinkInput = Schema.Struct({ url: OptionalText, query: OptionalText });

const LinkOutput = Schema.Struct({
  url: PreviewText,
  title: OptionalText,
  delivery: OptionalText,
  range: Schema.optional(Schema.Struct({ from: Schema.Number, to: Schema.Number })),
});

const LookupEmojiInput = Schema.Struct({ emojis: Schema.optional(Schema.Array(PreviewText)) });

const LookupEmojiOutput = Schema.Struct({
  results: Schema.Array(Schema.Struct({ name: PreviewText })),
});

const executeTools = (input: unknown) =>
  pipe(
    Schema.decodeUnknownOption(ExecuteInput)(input),
    Option.map(({ tools }) => tools),
    Option.getOrElse(() => []),
  );

const slimExecuteTool = ({ tool_slug, arguments: args }: typeof ExecuteTool.Type) => ({
  ...(tool_slug === undefined ? {} : { tool_slug }),
  ...Option.match(Schema.decodeUnknownOption(WebSearchArguments)(args), {
    onNone: () => ({}),
    onSome: (query) => ({ arguments: query }),
  }),
});

const webSearchResponse = (response: unknown) => ({
  data: {
    citations: pipe(
      webSearchSourcesOf(response),
      Array.dedupeWith((left, right) => left.hostname === right.hostname),
      Array.filterMap((source) => Schema.decodeUnknownOption(CitedSource)(source)),
    ),
  },
});

const executePayload = (source: TranscriptToolPayloadSource) => {
  const tools = executeTools(source.input);
  const isWebSearchCall = (index: number) =>
    pipe(
      Array.get(tools, index),
      Option.flatMapNullable(({ tool_slug }) => tool_slug),
      Option.exists(isWebSearchSlug),
    );

  return slimPayload(
    (input) =>
      Option.map(Schema.decodeUnknownOption(ExecuteInput)(input), ({ tools: called }) => ({
        tools: Array.map(called, slimExecuteTool),
      })),
    (output) =>
      Option.map(Schema.decodeUnknownOption(ExecuteOutput)(output), ({ data }) => ({
        data: {
          results: Array.map(data.results, ({ index, response }) => ({
            index,
            ...(response !== undefined && isWebSearchCall(index)
              ? { response: webSearchResponse(response) }
              : {}),
          })),
        },
      })),
  )(source);
};

const multiChoicePayload = (source: TranscriptToolPayloadSource) =>
  source.state === "input-available" && source.output === undefined
    ? slimPayload(Schema.decodeUnknownOption(PendingMultiChoiceInput), omitted)(source)
    : slimPayload(Schema.decodeUnknownOption(MultiChoiceInput), omitted)(source);

const CONNECTOR_PAYLOADS: Record.ReadonlyRecord<
  string,
  (source: TranscriptToolPayloadSource) => TranscriptToolPayload
> = {
  "tool-multiChoice": multiChoicePayload,
  "tool-createConnection": slimPayload(
    Schema.decodeUnknownOption(ConnectionInput),
    Schema.decodeUnknownOption(ConnectionOutput),
  ),
  "tool-SetTodos": slimPayload(Schema.decodeUnknownOption(TodoInput), omitted),
  "tool-TodoWrite": slimPayload(Schema.decodeUnknownOption(TodoInput), omitted),
  "tool-AddTodo": slimPayload(Schema.decodeUnknownOption(TodoInput), omitted),
  "tool-MarkTodoDone": slimPayload(
    Schema.decodeUnknownOption(TodoInput),
    Schema.decodeUnknownOption(TodoOutput),
  ),
  "tool-UpdateTodoStatus": slimPayload(
    Schema.decodeUnknownOption(TodoInput),
    Schema.decodeUnknownOption(TodoOutput),
  ),
  "tool-SearchConnectorTools": slimPayload(Schema.decodeUnknownOption(SearchToolsInput), omitted),
  "tool-ExecuteConnectorTools": executePayload,
  "tool-ConnectorWorkbench": slimPayload(Schema.decodeUnknownOption(WorkbenchInput), omitted),
  "tool-ViewAsset": slimPayload(
    Schema.decodeUnknownOption(AssetInput),
    Schema.decodeUnknownOption(ViewAssetOutput),
  ),
  "tool-FindInAsset": slimPayload(
    Schema.decodeUnknownOption(AssetInput),
    Schema.decodeUnknownOption(FindInAssetOutput),
  ),
  "tool-RenderAssetPage": slimPayload(
    Schema.decodeUnknownOption(AssetInput),
    Schema.decodeUnknownOption(RenderAssetPageOutput),
  ),
  "tool-ViewLink": slimPayload(
    Schema.decodeUnknownOption(LinkInput),
    Schema.decodeUnknownOption(LinkOutput),
  ),
  "tool-FindInLink": slimPayload(
    Schema.decodeUnknownOption(LinkInput),
    Schema.decodeUnknownOption(LinkOutput),
  ),
  "tool-LookupEmoji": slimPayload(
    Schema.decodeUnknownOption(LookupEmojiInput),
    Schema.decodeUnknownOption(LookupEmojiOutput),
  ),
  "tool-ListEmojis": slimPayload(omitted, omitted),
};

export const connectorToolPayload = (source: TranscriptToolPayloadSource & { type: string }) =>
  Option.map(Record.get(CONNECTOR_PAYLOADS, source.type), (payload) => payload(source));
