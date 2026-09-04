import type { AssistantContent, ModelMessage, ToolContent, UserContent } from "ai";
import { Array, pipe } from "effect";

const PART_CHAR_LIMIT = 4000;
const BLOCK_SEPARATOR = "\n\n";

type TranscriptPart =
  | Exclude<UserContent, string>[number]
  | Exclude<AssistantContent, string>[number]
  | ToolContent[number];

const clip = (text: string) =>
  text.length <= PART_CHAR_LIMIT ? text : `${text.slice(0, PART_CHAR_LIMIT)} [truncated]`;

const partToText = (part: TranscriptPart) => {
  switch (part.type) {
    case "text":
      return part.text;
    case "tool-call":
      return `[tool call ${part.toolName}] ${clip(JSON.stringify(part.input) ?? "")}`;
    case "tool-result":
      return `[tool result ${part.toolName}] ${clip(JSON.stringify(part.output) ?? "")}`;
    case "image":
      return "[image]";
    case "file":
      return "[file]";
    default:
      return "";
  }
};

const messageToText = (message: ModelMessage) => {
  if (typeof message.content === "string") {
    return message.content.length === 0 ? "" : `### ${message.role}\n${message.content}`;
  }

  const parts: readonly TranscriptPart[] = message.content;

  const body = pipe(
    parts,
    Array.map(partToText),
    Array.filter((text) => text.length > 0),
    Array.join("\n"),
  );

  return body.length === 0 ? "" : `### ${message.role}\n${body}`;
};

const omissionMarker = (count: number) => `[... ${count} earlier messages omitted ...]`;

export interface CompactionTranscriptOptions {
  readonly messages: readonly ModelMessage[];
  readonly budgetChars: number;
}

export const buildCompactionTranscript = ({
  messages,
  budgetChars,
}: CompactionTranscriptOptions) => {
  const rendered = pipe(
    messages,
    Array.map(messageToText),
    Array.filter((text) => text.length > 0),
  );

  const total = rendered.reduce((sum, block) => sum + block.length, 0);

  if (total <= budgetChars) return Array.join(rendered, BLOCK_SEPARATOR);

  const head = pipe(
    Array.head(rendered),
    Array.fromOption,
    Array.map((block) => block.slice(0, Math.floor(budgetChars / 2))),
  );
  const headLength = head.reduce((sum, block) => sum + block.length, 0);

  const newestFirst = Array.reverse(Array.drop(rendered, 1));
  const runningTotals = Array.drop(
    Array.scan(newestFirst, headLength, (sum, block) => sum + block.length),
    1,
  );
  const fitCount = Array.takeWhile(runningTotals, (sum) => sum <= budgetChars).length;
  const kept = Array.reverse(Array.take(newestFirst, fitCount));

  const omitted = rendered.length - head.length - kept.length;

  return Array.join(
    [...head, ...(omitted > 0 ? [omissionMarker(omitted)] : []), ...kept],
    BLOCK_SEPARATOR,
  );
};
