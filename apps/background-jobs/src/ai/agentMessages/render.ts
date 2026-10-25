import type {
  AgentBlockRef,
  AgentReferenceRef,
  AgentRenderLookups,
} from "@reintersect/tiptap/server";
import type { JSONContent } from "@tiptap/core";
import type {
  AgentMessage,
  AgentMessageBudget,
  AgentMessageData,
  AgentMessageInput,
  AgentMessageReaction,
  AgentMessageReplyTarget,
} from "./types.ts";
import { renderAgentDocument } from "@reintersect/tiptap/server";
import { Array, HashMap, Option, pipe, String } from "effect";
import { briefText } from "#ai/execute/text";
import { withMessageAttachments } from "#ai/messageAttachments";
import { surfacedLines } from "#ai/tools/surfacedNotes";
import { AGENT_MESSAGE_REPLY_EXCERPT_MAX_CHARS } from "./budgets.ts";

const ELLIPSIS = "…";

const BODY_SEPARATOR = "\n\n";

const REACTION_SEPARATOR = "; ";

const ONE_LINE_KINDS: ReadonlySet<string> = new Set(["call", "system", "moveLink"]);

export const referenceKey = ({ provider, identifier, url }: AgentReferenceRef) =>
  `${provider}\u0000${identifier}\u0000${url}`;

export const agentBlockKey = ({ kind, id }: AgentBlockRef) => `${kind}:${id}`;

const lookupsOf = (data: AgentMessageData): Partial<AgentRenderLookups> => ({
  reference: (ref) => HashMap.get(data.references, referenceKey(ref)),
  agentBlock: (ref) => HashMap.get(data.agentBlocks, agentBlockKey(ref)),
  integrationBlock: (blockId) => HashMap.get(data.appBlocks, blockId),
  poll: (pollId) => HashMap.get(data.polls, pollId),
  asset: ({ id }) => HashMap.get(data.assets, id),
  voiceMemo: (fileUploadId) => HashMap.get(data.voiceMemos, fileUploadId),
});

export const isOneLineRow = ({ kind }: Pick<AgentMessageInput, "kind">) => ONE_LINE_KINDS.has(kind);

export const messageDocument = ({ content, attachments }: AgentMessageInput) =>
  withMessageAttachments({ content, attachments });

const oneLine = (text: string) => String.trim(briefText(text).replaceAll(/\s+/gu, " "));

export const excerptText = (content: JSONContent) => {
  const line = oneLine(renderAgentDocument(content));

  return line.length > AGENT_MESSAGE_REPLY_EXCERPT_MAX_CHARS
    ? `${String.trimEnd(line.slice(0, AGENT_MESSAGE_REPLY_EXCERPT_MAX_CHARS - ELLIPSIS.length))}${ELLIPSIS}`
    : line;
};

interface MessageBodyOptions {
  readonly row: AgentMessageInput;
  readonly data: AgentMessageData;
  readonly budget: AgentMessageBudget;
}

const messageBody = ({ row, data, budget }: MessageBodyOptions) => {
  if (isOneLineRow(row)) {
    return {
      body: Option.getOrElse(HashMap.get(data.oneLiners, row.id), () => ""),
      truncated: false,
    };
  }

  const document = messageDocument(row);
  const lookups = lookupsOf(data);
  const full = String.trim(briefText(renderAgentDocument(document, { lookups })));
  const body = Option.match(Option.fromNullable(budget.perMessage), {
    onNone: () => full,
    onSome: (maxChars) =>
      String.trim(briefText(renderAgentDocument(document, { lookups, maxChars }))),
  });

  return { body, truncated: body !== full };
};

const kindLabel = (row: AgentMessageInput) => (isOneLineRow(row) ? row.kind : row.authorKind);

const replyLabel = (replyTo: Option.Option<AgentMessageReplyTarget>) =>
  Option.match(replyTo, {
    onNone: () => "",
    onSome: ({ authorName, excerpt }) => `, in reply to ${authorName}: "${excerpt}"`,
  });

const messageHeader = (row: AgentMessageInput, replyTo: Option.Option<AgentMessageReplyTarget>) => {
  const edited = Option.match(Option.fromNullable(row.editedAt), {
    onNone: () => "",
    onSome: (at) => ` edited ${at.toISOString()}`,
  });

  return `### ${row.authorName} (${kindLabel(row)}) at ${row.createdAt.toISOString()}${edited} (${row.id}${replyLabel(replyTo)})`;
};

const reactionText = ({ label, names }: AgentMessageReaction) =>
  Array.match(names, {
    onEmpty: () => label,
    onNonEmpty: (present) => `${label} ${Array.join(present, ", ")}`,
  });

const reactionsLine = (reactions: ReadonlyArray<AgentMessageReaction>) =>
  Array.match(reactions, {
    onEmpty: () => Option.none<string>(),
    onNonEmpty: (present) =>
      Option.some(`Reactions: ${Array.join(Array.map(present, reactionText), REACTION_SEPARATOR)}`),
  });

interface RenderAgentMessageOptions {
  readonly row: AgentMessageInput;
  readonly data: AgentMessageData;
  readonly budget: AgentMessageBudget;
}

export const renderAgentMessage = ({ row, data, budget }: RenderAgentMessageOptions) => {
  const replyTo = pipe(
    Option.fromNullable(row.replyToMessageId),
    Option.flatMap((targetId) => HashMap.get(data.replyTargets, targetId)),
  );
  const header = messageHeader(row, replyTo);
  const { body, truncated } = messageBody({ row, data, budget });
  const reactions = Option.getOrElse(HashMap.get(data.reactions, row.id), Array.empty);
  const line = reactionsLine(reactions);
  const notes = Option.getOrElse(HashMap.get(data.notes, row.id), Array.empty);

  return {
    id: row.id,
    header,
    body,
    truncated,
    reactions,
    reactionsLine: line,
    notes,
    replyTo,
    text: Array.join(
      [
        Array.join(Array.filter([header, body], String.isNonEmpty), BODY_SEPARATOR),
        ...Option.toArray(line),
        ...surfacedLines(notes),
      ],
      "\n",
    ),
  } satisfies AgentMessage;
};
