import type { QueryResultType } from "@reintersect/database/zero";
import type { queries } from "@reintersect/zero";
import { m } from "@reintersect/copy/messages";
import { Array, Duration, Match } from "effect";

export type ChatImportRow = NonNullable<QueryResultType<typeof queries.chatImports.current>>;

type StageRow = Omit<ChatImportRow, "sharedTeams">;

type TrackStatus = ChatImportRow["messagesStatus"];

type ExportPart = ChatImportRow["exportParts"][number];

type ChatImportWorkingStage =
  | { readonly kind: "parsing"; readonly parts: number }
  | {
      readonly kind: "readingHistory";
      readonly done: number;
      readonly total: number;
      readonly messages: number;
    }
  | { readonly kind: "importing"; readonly messages: number; readonly threads: number }
  | { readonly kind: "promoting"; readonly messages: number; readonly threads: number }
  | {
      readonly kind: "downloadingFiles";
      readonly downloaded: number;
      readonly total: number;
      readonly estimatedEndAt: number | null;
    }
  | { readonly kind: "remembering"; readonly done: number; readonly planned: number };

export type ChatImportWorkingView = ChatImportWorkingStage & {
  readonly provider: ChatImportRow["provider"];
};

const HOME_CARD_STEPS: ReadonlyArray<ChatImportRow["wizardStep"]> = ["export", "done"];

const WORKING_TRACK_STATUSES: ReadonlyArray<TrackStatus> = ["queued", "running"];

const TERMINAL_TRACK_STATUSES: ReadonlyArray<TrackStatus> = ["completed", "skipped", "failed"];

const READING_PART_STATUSES: ReadonlyArray<ExportPart["status"]> = [
  "uploaded",
  "inspecting",
  "inspected",
];

const MINUTE_MS = Duration.toMillis(Duration.minutes(1));

const isOpenReservation = (part: ExportPart, parts: ReadonlyArray<ExportPart>) =>
  part.status === "reserved" &&
  !Array.some(
    parts,
    (other) =>
      other.status !== "reserved" &&
      other.fileName === part.fileName &&
      other.sizeBytes === part.sizeBytes,
  );

const downloadingFiles = (row: StageRow): ChatImportWorkingStage => ({
  kind: "downloadingFiles",
  downloaded: row.filesDownloaded,
  total: row.filesTotal,
  estimatedEndAt: row.filesEstimatedEndAt,
});

const promoting = (row: StageRow): ChatImportWorkingStage => ({
  kind: "promoting",
  messages: row.messagesImported,
  threads: row.threadsImported,
});

const remembering = (row: StageRow): ChatImportWorkingStage => ({
  kind: "remembering",
  done: row.memoryUnitsDone,
  planned: row.memoryUnitsPlanned,
});

const importing = (row: StageRow): ChatImportWorkingStage => ({
  kind: "importing",
  messages: row.messagesImported,
  threads: row.threadsImported,
});

const afterMessagesStage = (row: StageRow) => {
  if (Array.contains(WORKING_TRACK_STATUSES, row.filesStatus)) return downloadingFiles(row);
  if (!Array.contains(TERMINAL_TRACK_STATUSES, row.filesStatus)) return importing(row);
  if (Array.contains(WORKING_TRACK_STATUSES, row.memoryStatus)) return remembering(row);

  return promoting(row);
};

const afterCrawlStage = (row: StageRow, promotionPending: boolean) => {
  if (Array.contains(WORKING_TRACK_STATUSES, row.filesStatus)) return downloadingFiles(row);
  if (!promotionPending && Array.contains(WORKING_TRACK_STATUSES, row.memoryStatus)) {
    return remembering(row);
  }

  return promoting(row);
};

const exportStage = (row: StageRow): ChatImportWorkingStage | null => {
  const parts = Array.filter(row.exportParts, (part) => part.status !== "failed");

  if (
    Array.contains(WORKING_TRACK_STATUSES, row.messagesStatus) ||
    Array.some(parts, (part) => part.status === "importing")
  ) {
    return importing(row);
  }
  if (Array.some(parts, (part) => isOpenReservation(part, parts))) return null;
  if (Array.some(parts, (part) => Array.contains(READING_PART_STATUSES, part.status))) {
    return { kind: "parsing", parts: parts.length };
  }

  return null;
};

const crawlsHistory = ({ provider, source }: Pick<StageRow, "provider" | "source">) =>
  provider === "discord" && source === "oauth";

const workingStage = (row: StageRow) => {
  const promotionPending = Array.some(
    row.groups,
    (group) => group.confirmed && group.teamId !== null && group.promotionCompletedAt === null,
  );
  const crawled = crawlsHistory(row);

  if (row.messagesStatus === "completed" && crawled) return afterCrawlStage(row, promotionPending);
  if (row.messagesStatus === "completed") {
    return promotionPending ? promoting(row) : afterMessagesStage(row);
  }
  if (crawled) {
    return {
      kind: "readingHistory" as const,
      done: row.historyChannelsDone,
      total: row.historyChannelsTotal,
      messages: row.messagesImported,
    };
  }

  return exportStage(row);
};

const isRunning = (row: StageRow | undefined): row is StageRow =>
  row !== undefined &&
  row.status === "active" &&
  row.dismissedAt === null &&
  Array.contains(HOME_CARD_STEPS, row.wizardStep);

export const chatImportWorkingView = (row: StageRow | undefined): ChatImportWorkingView | null => {
  if (!isRunning(row)) return null;

  const stage = workingStage(row);

  return stage === null ? null : { ...stage, provider: row.provider };
};

const titleOf = (view: ChatImportWorkingView) =>
  Match.value(view.kind).pipe(
    Match.when("parsing", () => m.chat_import_home_title_inspecting()),
    Match.when("downloadingFiles", () => m.chat_import_home_title_files()),
    Match.when("remembering", () => m.chat_import_home_title_remembering()),
    Match.when("readingHistory", () =>
      view.provider === "discord"
        ? m.chat_import_home_title_reading_discord()
        : m.chat_import_home_title_importing(),
    ),
    Match.orElse(() => m.chat_import_home_title_importing()),
  );

const etaLine = (estimatedEndAt: number | null, now: number) => {
  if (estimatedEndAt === null || estimatedEndAt <= now) return null;

  const minutes = Math.ceil((estimatedEndAt - now) / MINUTE_MS);
  if (minutes < 60) return m.chat_import_eta_minutes({ count: minutes });

  return m.chat_import_eta_hours({ count: Math.round(minutes / 60) });
};

const statusLine = (view: ChatImportWorkingView, now: number) =>
  Match.value(view).pipe(
    Match.discriminatorsExhaustive("kind")({
      parsing: ({ parts }) => m.chat_import_progress_reading_parts({ count: parts }),
      readingHistory: ({ done, total }) =>
        total === 0
          ? m.chat_import_progress_starting()
          : m.chat_import_progress_reading_history({ done, count: total }),
      downloadingFiles: ({ estimatedEndAt }) => etaLine(estimatedEndAt, now),
      remembering: ({ done, planned }) =>
        planned === 0
          ? m.chat_import_progress_starting()
          : m.chat_import_progress_remembering({ done, count: planned }),
      promoting: ({ threads }) => m.chat_import_progress_promoting({ count: threads }),
      importing: ({ messages, threads }) =>
        messages === 0
          ? m.chat_import_progress_starting()
          : m.chat_import_progress_so_far({
              messages: m.chat_import_count_messages({ count: messages }),
              threads: m.chat_import_count_threads({ count: threads }),
            }),
    }),
  );

const archivedLine = (view: ChatImportWorkingView) => {
  if (view.kind === "promoting" || (view.kind === "readingHistory" && view.messages > 0)) {
    return m.chat_import_progress_in_archive({ count: view.messages });
  }

  return null;
};

const progressOf = (view: ChatImportWorkingView) => {
  if (view.kind === "readingHistory" && view.total > 0) {
    return { label: m.chat_import_progress_history_label(), value: view.done / view.total };
  }
  if (view.kind === "downloadingFiles" && view.total > 0) {
    return { label: m.chat_import_progress_files_label(), value: view.downloaded / view.total };
  }
  if (view.kind === "remembering" && view.planned > 0) {
    return { label: m.chat_import_progress_memory_label(), value: view.done / view.planned };
  }
  return null;
};

export const describeChatImport = (view: ChatImportWorkingView, now: number) => ({
  archived: archivedLine(view),
  line: statusLine(view, now),
  progress: progressOf(view),
  title: titleOf(view),
});
