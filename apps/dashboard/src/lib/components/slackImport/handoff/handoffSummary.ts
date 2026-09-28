import type { LineStatus } from "$lib/components/slackImport/StatusLine.svelte";
import type { SlackImportExportPartRow, SlackImportRow } from "$lib/components/slackImport/types";
import { m } from "@reintersect/copy/messages";
import { Array } from "effect";

export type HandoffLineKey =
  | "circles"
  | "invites"
  | "announcement"
  | "extras"
  | "bookmarks"
  | "customEmoji"
  | "history";

export interface HandoffLine {
  readonly key: HandoffLineKey;
  readonly status: LineStatus;
  readonly text: string;
}

export interface HandoffSummaryOptions {
  readonly row: SlackImportRow;
  readonly circles: number;
  readonly channels: number;
  readonly alreadyHere: number | null;
  readonly exportParts: ReadonlyArray<SlackImportExportPartRow>;
  readonly uploading: boolean;
}

type TrackStatus = SlackImportRow["extrasStatus"];

type PartStatus = SlackImportExportPartRow["status"];

const WORKING_TRACK_STATUSES: ReadonlyArray<TrackStatus> = ["queued", "running"];

const READING_PART_STATUSES: ReadonlyArray<PartStatus> = ["uploaded", "inspecting", "inspected"];

const circlesLine = ({ circles, channels }: HandoffSummaryOptions): HandoffLine => {
  if (circles === 0) {
    return { key: "circles", status: "skipped", text: m.slack_import_handoff_no_circles() };
  }

  return {
    key: "circles",
    status: "done",
    text: m.slack_import_handoff_circles({
      circles: m.slack_import_count_circles({ count: circles }),
      channels: m.slack_import_count_channels({ count: channels }),
    }),
  };
};

const invitesLine = ({ row, alreadyHere }: HandoffSummaryOptions): HandoffLine => {
  if (row.invitedCount === 0 && (alreadyHere ?? 0) === 0) {
    return { key: "invites", status: "skipped", text: m.slack_import_handoff_no_invites() };
  }

  const invites = m.slack_import_count_invites({ count: row.invitedCount });
  const text =
    alreadyHere === null
      ? invites
      : m.slack_import_handoff_invites_already_here({ invites, count: alreadyHere });

  return { key: "invites", status: "done", text };
};

const announcementLines = ({ row }: HandoffSummaryOptions): ReadonlyArray<HandoffLine> => {
  if (row.source !== "oauth") return [];
  if (row.announcedAt === null) {
    return [
      { key: "announcement", status: "skipped", text: m.slack_import_handoff_no_announcement() },
    ];
  }

  return [{ key: "announcement", status: "done", text: m.slack_import_handoff_announced() }];
};

const importedExtrasLines = (row: SlackImportRow): ReadonlyArray<HandoffLine> => [
  ...(row.bookmarksImported > 0
    ? [
        {
          key: "bookmarks",
          status: "done",
          text: m.slack_import_handoff_bookmarks({
            bookmarks: m.slack_import_count_bookmarks({ count: row.bookmarksImported }),
          }),
        } satisfies HandoffLine,
      ]
    : []),
  ...(row.customEmojiImported > 0
    ? [
        {
          key: "customEmoji",
          status: "done",
          text: m.slack_import_handoff_custom_emoji({
            emoji: m.slack_import_count_custom_emoji({ count: row.customEmojiImported }),
          }),
        } satisfies HandoffLine,
      ]
    : []),
];

const extrasLines = ({ row }: HandoffSummaryOptions): ReadonlyArray<HandoffLine> => {
  if (Array.contains(WORKING_TRACK_STATUSES, row.extrasStatus)) {
    return [{ key: "extras", status: "pending", text: m.slack_import_handoff_extras_working() }];
  }

  const imported = importedExtrasLines(row);
  if (imported.length > 0) return imported;
  if (row.extrasStatus === "completed") {
    return [{ key: "extras", status: "done", text: m.slack_import_handoff_extras_none() }];
  }
  if (row.source !== "oauth") return [];

  return [{ key: "extras", status: "skipped", text: m.slack_import_handoff_extras_stayed() }];
};

const importedHistoryText = (row: SlackImportRow) => {
  if (row.messagesImported === 0) {
    return m.slack_import_handoff_history_empty({ days: row.windowDays });
  }

  const messages = m.slack_import_count_messages({ count: row.messagesImported });
  if (row.conversationsPromoted === 0) return m.slack_import_handoff_history_messages({ messages });

  return m.slack_import_handoff_history_done({
    messages,
    conversations: m.slack_import_count_conversations({ count: row.conversationsPromoted }),
  });
};

const historyDoneText = (row: SlackImportRow) =>
  row.channelsFolded > 0
    ? m.slack_import_handoff_history_folded({
        history: importedHistoryText(row),
        count: row.channelsFolded,
      })
    : importedHistoryText(row);

const historyPendingText = ({ row, exportParts, uploading }: HandoffSummaryOptions) => {
  if (
    Array.contains(WORKING_TRACK_STATUSES, row.messagesStatus) ||
    Array.some(exportParts, (part) => part.status === "importing")
  ) {
    return m.slack_import_home_title_importing();
  }
  if (uploading) return m.slack_import_home_title_uploading();
  if (
    row.source === "export" ||
    Array.some(exportParts, (part) => Array.contains(READING_PART_STATUSES, part.status))
  ) {
    return m.slack_import_home_title_inspecting();
  }

  return null;
};

const historyLine = (options: HandoffSummaryOptions): HandoffLine => {
  if (options.row.messagesStatus === "completed") {
    return { key: "history", status: "done", text: historyDoneText(options.row) };
  }

  const pending = historyPendingText(options);
  if (pending === null) {
    return { key: "history", status: "todo", text: m.slack_import_handoff_history_waiting() };
  }

  return { key: "history", status: "pending", text: pending };
};

export const handoffSummary = (options: HandoffSummaryOptions): ReadonlyArray<HandoffLine> => [
  circlesLine(options),
  invitesLine(options),
  ...announcementLines(options),
  ...extrasLines(options),
  historyLine(options),
];
