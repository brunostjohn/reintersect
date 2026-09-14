import { Array, pipe } from "effect";

const BLOCK_SEPARATOR = "\n\n";

const COMPACTED_CONTEXT_PREAMBLE = `The conversation before this point outgrew the context window and was compacted. Everything earlier was replaced by the summary below, which you wrote from the full transcript, followed by the user's earlier messages kept verbatim. Treat this block as your own memory of the conversation: continue the work from this state, do not restart or redo completed work, and do not mention the compaction to the user.`;

const RETAINED_MESSAGES_HEADING = "## Earlier user messages, verbatim, oldest first";

export interface RenderCompactionBodyOptions {
  readonly summary: string;
  readonly retainedUserMessages: readonly string[];
}

const retainedMessageBlock = (text: string, index: number) =>
  `<user_message index="${index + 1}">\n${text}\n</user_message>`;

export const renderCompactionBody = ({
  summary,
  retainedUserMessages,
}: RenderCompactionBodyOptions) =>
  pipe(
    [
      COMPACTED_CONTEXT_PREAMBLE,
      `## Summary\n${summary.trim()}`,
      ...(Array.isEmptyReadonlyArray(retainedUserMessages)
        ? []
        : [
            [
              RETAINED_MESSAGES_HEADING,
              ...Array.map(retainedUserMessages, retainedMessageBlock),
            ].join(BLOCK_SEPARATOR),
          ]),
    ],
    Array.join(BLOCK_SEPARATOR),
  );
