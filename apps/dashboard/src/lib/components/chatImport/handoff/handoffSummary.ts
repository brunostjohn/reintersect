import type { LineStatus } from "$lib/components/chatImport/StatusLine.svelte";
import type {
  ChatImportExportPartRow,
  ChatImportProvider,
  ChatImportRow,
} from "$lib/components/chatImport/types";
import { m } from "@reintersect/copy/messages";
import { Array, Option } from "effect";
import { historySource, promotionPending } from "$lib/components/chatImport/home/importStage";
import { structureView } from "$lib/components/chatImport/structure/structureView";

export type HandoffLineKey =
  | "circles"
  | "invites"
  | "announcement"
  | "extras"
  | "bookmarks"
  | "customEmoji"
  | "history"
  | "files"
  | "structure";

export interface HandoffLine {
  readonly key: HandoffLineKey;
  readonly status: LineStatus;
  readonly text: string;
}

export interface HandoffSummaryOptions {
  readonly row: ChatImportRow;
  readonly circles: number;
  readonly channels: number;
  readonly alreadyHere: number | null;
  readonly exportParts: ReadonlyArray<ChatImportExportPartRow>;
  readonly uploading: boolean;
}

type TrackStatus = ChatImportRow["extrasStatus"];

type PartStatus = ChatImportExportPartRow["status"];

const WORKING_TRACK_STATUSES: ReadonlyArray<TrackStatus> = ["queued", "running"];

const READING_PART_STATUSES: ReadonlyArray<PartStatus> = ["uploaded", "inspecting", "inspected"];

interface ProviderHandoffCopy {
  readonly uploading: string;
  readonly announced: string;
  readonly extrasWorking: string;
  readonly extrasNone: string;
  readonly extrasStayed: string;
}

const HANDOFF_COPY: Record<ChatImportProvider, ProviderHandoffCopy> = {
  slack: {
    uploading: m.chat_import_home_title_uploading(),
    announced: m.chat_import_handoff_announced(),
    extrasWorking: m.chat_import_handoff_extras_working(),
    extrasNone: m.chat_import_handoff_extras_none(),
    extrasStayed: m.chat_import_handoff_extras_stayed(),
  },
  discord: {
    uploading: m.chat_import_home_title_uploading_discord(),
    announced: m.chat_import_handoff_announced_discord(),
    extrasWorking: m.chat_import_handoff_extras_working_discord(),
    extrasNone: m.chat_import_handoff_extras_none_discord(),
    extrasStayed: m.chat_import_handoff_extras_stayed_discord(),
  },
};

const isWorking = (status: TrackStatus) => Array.contains(WORKING_TRACK_STATUSES, status);

const circlesLine = ({ circles, channels }: HandoffSummaryOptions): HandoffLine => {
  if (circles === 0) {
    return { key: "circles", status: "skipped", text: m.chat_import_handoff_no_circles() };
  }

  return {
    key: "circles",
    status: "done",
    text: m.chat_import_handoff_circles({
      circles: m.chat_import_count_circles({ count: circles }),
      channels: m.chat_import_count_channels({ count: channels }),
    }),
  };
};

const invitesLine = ({ row, alreadyHere }: HandoffSummaryOptions): HandoffLine => {
  if (row.invitedCount === 0 && (alreadyHere ?? 0) === 0) {
    return { key: "invites", status: "skipped", text: m.chat_import_handoff_no_invites() };
  }

  const invites = m.chat_import_count_invites({ count: row.invitedCount });
  const text =
    alreadyHere === null
      ? invites
      : m.chat_import_handoff_invites_already_here({ invites, count: alreadyHere });

  return { key: "invites", status: "done", text };
};

const announcementLines = ({ row }: HandoffSummaryOptions): ReadonlyArray<HandoffLine> => {
  if (row.source !== "oauth") return [];
  if (row.announcedAt === null) {
    return [
      { key: "announcement", status: "skipped", text: m.chat_import_handoff_no_announcement() },
    ];
  }

  return [{ key: "announcement", status: "done", text: HANDOFF_COPY[row.provider].announced }];
};

const importedExtrasLines = (row: ChatImportRow): ReadonlyArray<HandoffLine> => [
  ...(row.bookmarksImported > 0
    ? [
        {
          key: "bookmarks",
          status: "done",
          text: m.chat_import_handoff_bookmarks({
            bookmarks: m.chat_import_count_bookmarks({ count: row.bookmarksImported }),
          }),
        } satisfies HandoffLine,
      ]
    : []),
  ...(row.customEmojiImported > 0
    ? [
        {
          key: "customEmoji",
          status: "done",
          text: m.chat_import_handoff_custom_emoji({
            emoji: m.chat_import_count_custom_emoji({ count: row.customEmojiImported }),
          }),
        } satisfies HandoffLine,
      ]
    : []),
];

const extrasLines = ({ row }: HandoffSummaryOptions): ReadonlyArray<HandoffLine> => {
  const copy = HANDOFF_COPY[row.provider];

  if (isWorking(row.extrasStatus)) {
    return [{ key: "extras", status: "pending", text: copy.extrasWorking }];
  }

  const imported = importedExtrasLines(row);
  if (imported.length > 0) return imported;
  if (row.extrasStatus === "completed") {
    return [{ key: "extras", status: "done", text: copy.extrasNone }];
  }
  if (row.source !== "oauth") return [];

  return [{ key: "extras", status: "skipped", text: copy.extrasStayed }];
};

const importedHistoryText = (row: ChatImportRow) => {
  if (row.messagesImported === 0) {
    return m.chat_import_handoff_history_empty({ days: row.windowDays });
  }

  const messages = m.chat_import_count_messages({ count: row.messagesImported });
  if (row.conversationsPromoted === 0) return m.chat_import_handoff_history_messages({ messages });

  return m.chat_import_handoff_history_done({
    messages,
    conversations: m.chat_import_count_conversations({ count: row.conversationsPromoted }),
  });
};

const historyDoneText = (row: ChatImportRow) =>
  row.channelsFolded > 0
    ? m.chat_import_handoff_history_folded({
        history: importedHistoryText(row),
        count: row.channelsFolded,
      })
    : importedHistoryText(row);

const historyPendingText = ({ row, exportParts, uploading }: HandoffSummaryOptions) => {
  if (
    Array.contains(WORKING_TRACK_STATUSES, row.messagesStatus) ||
    Array.some(exportParts, (part) => part.status === "importing")
  ) {
    return m.chat_import_home_title_importing();
  }
  if (uploading) return HANDOFF_COPY[row.provider].uploading;
  if (
    row.source === "export" ||
    Array.some(exportParts, (part) => Array.contains(READING_PART_STATUSES, part.status))
  ) {
    return m.chat_import_home_title_inspecting();
  }

  return null;
};

const crawlPendingText = (row: ChatImportRow) => {
  if (row.messagesStatus === "completed") {
    return m.chat_import_progress_promoting({ count: row.threadsImported });
  }
  if (row.historyChannelsTotal === 0) return m.chat_import_progress_starting();

  return m.chat_import_progress_reading_history({
    done: row.historyChannelsDone,
    count: row.historyChannelsTotal,
  });
};

const crawlHistoryLine = (row: ChatImportRow): HandoffLine =>
  row.messagesStatus === "completed" && !promotionPending(row)
    ? { key: "history", status: "done", text: historyDoneText(row) }
    : { key: "history", status: "pending", text: crawlPendingText(row) };

const filesLines = (row: ChatImportRow): ReadonlyArray<HandoffLine> => {
  if (isWorking(row.filesStatus) && row.filesTotal > 0) {
    return [
      {
        key: "files",
        status: "pending",
        text: m.chat_import_handoff_files({
          downloaded: row.filesDownloaded,
          count: row.filesTotal,
        }),
      },
    ];
  }
  if (row.filesStatus === "completed" && row.filesDownloaded > 0) {
    return [
      {
        key: "files",
        status: "done",
        text: m.chat_import_handoff_files_done({ count: row.filesDownloaded }),
      },
    ];
  }

  return [];
};

const historyLine = (options: HandoffSummaryOptions): HandoffLine => {
  if (options.row.messagesStatus === "completed") {
    return { key: "history", status: "done", text: historyDoneText(options.row) };
  }

  const pending = historyPendingText(options);
  if (pending === null) {
    return { key: "history", status: "todo", text: m.chat_import_handoff_history_waiting() };
  }

  return { key: "history", status: "pending", text: pending };
};

const historyLines = (options: HandoffSummaryOptions): ReadonlyArray<HandoffLine> =>
  historySource(options.row) === "server"
    ? [crawlHistoryLine(options.row), ...filesLines(options.row)]
    : [historyLine(options)];

const structureLines = ({ row }: HandoffSummaryOptions): ReadonlyArray<HandoffLine> =>
  Option.toArray(
    Option.map(
      structureView(row),
      ({ kind, text }): HandoffLine => ({
        key: "structure",
        status: kind === "done" ? "done" : "pending",
        text,
      }),
    ),
  );

export const handoffSummary = (options: HandoffSummaryOptions): ReadonlyArray<HandoffLine> => [
  circlesLine(options),
  invitesLine(options),
  ...announcementLines(options),
  ...extrasLines(options),
  ...historyLines(options),
  ...structureLines(options),
];
