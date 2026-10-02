import type { WebSearchSource } from "@reintersect/background-jobs/ai";
import type { TranscriptSummary } from "@reintersect/database/agentTranscript";
import type { LiveTurns } from "$lib/components/agents/live";
import { webSearchSourcesOf } from "@reintersect/background-jobs/ai";
import { Array, Option, Schema } from "effect";

const INLINE_ATTACHMENT_ID =
  /<(?:FileDownload\b[^>]*?\battachmentId|Video\b[^>]*?\bassetId)="([^"]+)"/gu;

const decodeText = Schema.decodeUnknownOption(
  Schema.Struct({ type: Schema.Literal("text"), text: Schema.String }),
);

const decodeExecuteOutput = Schema.decodeUnknownOption(
  Schema.Struct({
    type: Schema.Literal("tool-ExecuteConnectorTools"),
    state: Schema.Literal("output-available"),
    output: Schema.Struct({
      data: Schema.optional(
        Schema.NullishOr(
          Schema.Struct({
            results: Schema.optional(
              Schema.Array(Schema.Struct({ response: Schema.optional(Schema.Unknown) })),
            ),
          }),
        ),
      ),
    }),
  }),
);

interface ExecuteResult {
  readonly response?: unknown;
}

interface LiveTurnPartsOptions {
  live: LiveTurns;
  messageId: string;
  summary: TranscriptSummary | undefined;
}

const liveChainAnchors = ({ live, messageId, summary }: LiveTurnPartsOptions) => [
  ...(summary?.lastSegment?.kind === "chain" ? [summary.lastSegment.anchor] : []),
  ...Array.filterMap(live.liveRows(messageId), ({ assistantSegment }) =>
    assistantSegment.kind === "chain" ? Option.some(assistantSegment.anchor) : Option.none(),
  ),
];

export const liveItemParts = (options: LiveTurnPartsOptions) =>
  Array.flatMap(liveChainAnchors(options), (anchor) =>
    Array.map(options.live.liveItems(options.messageId, anchor), ({ part }) => part),
  );

export const liveTextParts = ({ live, messageId }: LiveTurnPartsOptions) =>
  Array.filterMap(live.liveRows(messageId), ({ assistantSegment }) =>
    assistantSegment.kind === "text" ? Option.fromNullable(assistantSegment.part) : Option.none(),
  );

const resultSources = (results: ReadonlyArray<ExecuteResult>): ReadonlyArray<WebSearchSource> =>
  Array.flatMap(results, ({ response }) => webSearchSourcesOf(response));

const idsInText = (text: string): ReadonlyArray<string> =>
  Array.filterMap([...text.matchAll(INLINE_ATTACHMENT_ID)], (match) =>
    Option.fromNullable(match[1]),
  );

export const citationsOf = (parts: readonly unknown[]): ReadonlyArray<WebSearchSource> =>
  Array.flatMap(
    Array.getSomes(Array.map(parts, (part) => decodeExecuteOutput(part))),
    ({ output }) => resultSources(output.data?.results ?? []),
  );

export const inlineAttachmentIdsOf = (parts: readonly unknown[]): ReadonlyArray<string> =>
  Array.flatMap(Array.getSomes(Array.map(parts, (part) => decodeText(part))), ({ text }) =>
    idsInText(text),
  );
