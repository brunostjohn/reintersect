import { m } from "@reintersect/copy/messages";
import { Array, pipe, String } from "effect";

export type HistorySource = "export" | "server";

export interface DoneSummary {
  readonly historySource: HistorySource;
  readonly messages: number;
  readonly conversations: number;
  readonly customEmoji: number;
  readonly dmMessages: number;
  readonly channelsFolded: number;
  readonly windowDays: number;
}

export interface RememberingProgress {
  readonly done: number;
  readonly planned: number;
}

interface DirectMessagesSummary {
  readonly dmMessages: number;
  readonly dmConversations: number;
}

interface CountedItem {
  readonly count: number;
  readonly label: string;
}

const joinList = (items: Array.NonEmptyReadonlyArray<string>) => {
  const [first, second, third] = items;
  if (second === undefined) return first;
  if (third === undefined) return m.chat_import_done_list_two({ first, second });

  return m.chat_import_done_list_three({ first, second, third });
};

interface PlacedSentenceOptions {
  readonly items: string;
  readonly single: boolean;
  readonly inWorkspace: boolean;
}

const placedSentence = ({ items, single, inWorkspace }: PlacedSentenceOptions) => {
  if (inWorkspace) {
    return single
      ? m.chat_import_done_in_workspace_single({ items })
      : m.chat_import_done_in_workspace({ items });
  }

  return single
    ? m.chat_import_done_in_circles_single({ items })
    : m.chat_import_done_in_circles({ items });
};

const noMessagesLine = ({ historySource, windowDays }: DoneSummary) =>
  historySource === "server"
    ? m.chat_import_done_no_messages_server({ days: windowDays })
    : m.chat_import_done_no_messages({ days: windowDays });

export const importedHistory = ({
  messages,
  conversations,
  dmMessages,
  channelsFolded,
}: DoneSummary) => messages > 0 || conversations > 0 || dmMessages > 0 || channelsFolded > 0;

export const directMessagesLine = ({ dmMessages, dmConversations }: DirectMessagesSummary) =>
  m.chat_import_done_direct_messages({
    messages: m.chat_import_count_direct_messages({ count: dmMessages }),
    conversations: m.chat_import_count_conversations({ count: dmConversations }),
  });

const placedLine = (summary: DoneSummary) => {
  const { messages, conversations, customEmoji } = summary;
  const counted = Array.filter<CountedItem>(
    [
      { count: messages, label: m.chat_import_count_messages({ count: messages }) },
      {
        count: conversations,
        label: m.chat_import_count_conversations({ count: conversations }),
      },
      { count: customEmoji, label: m.chat_import_count_custom_emoji({ count: customEmoji }) },
    ],
    ({ count }) => count > 0,
  );

  return Array.match(counted, {
    onEmpty: () =>
      importedHistory(summary)
        ? ""
        : `${noMessagesLine(summary)} ${m.chat_import_done_nothing_changed()}`,
    onNonEmpty: (items) => {
      const sentence = placedSentence({
        items: joinList(Array.map(items, ({ label }) => label)),
        single: items.length === 1 && Array.headNonEmpty(items).count === 1,
        inWorkspace: customEmoji > 0,
      });

      return importedHistory(summary) ? sentence : `${sentence} ${noMessagesLine(summary)}`;
    },
  });
};

export const doneSummaryLine = (summary: DoneSummary) =>
  pipe(
    [
      placedLine(summary),
      summary.channelsFolded > 0
        ? m.chat_import_done_folded({ count: summary.channelsFolded })
        : "",
    ],
    Array.filter(String.isNonEmpty),
    Array.join(" "),
  );

export const emojiSkippedLine = (count: number) => m.chat_import_done_emoji_skipped({ count });

export const memoriesLine = (count: number) => m.chat_import_done_memories({ count });

export const rememberingLine = ({ done, planned }: RememberingProgress) =>
  planned === 0
    ? m.chat_import_done_remembering()
    : m.chat_import_done_remembering_progress({ done, count: planned });
