import type { ChatImportProvider, ChatImportRow } from "$lib/components/chatImport/types";
import type { HistorySource } from "./doneCopy";
import { m } from "@reintersect/copy/messages";
import { Array } from "effect";
import { sameExportPart } from "$lib/components/chatImport/upload/validateExportFile";
import { importedHistory } from "./doneCopy";
import { DISCORD_HOME_CARD_TITLES, HOME_CARD_TITLES } from "./homeCopy";

type StageRow = Omit<ChatImportRow, "sharedTeams">;

type TrackStatus = ChatImportRow["messagesStatus"];

type ExportPartRow = ChatImportRow["exportParts"][number];

type PartStatus = ExportPartRow["status"];

type FailedStage = ChatImportRow["failedStage"];

type FailureCode = ChatImportRow["failureCode"];

type HomeCardStage =
  | { readonly kind: "awaitingExport" }
  | { readonly kind: "uploading" }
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
  | { readonly kind: "remembering"; readonly done: number; readonly planned: number }
  | {
      readonly kind: "done";
      readonly historySource: HistorySource;
      readonly messages: number;
      readonly conversations: number;
      readonly files: number;
      readonly customEmoji: number;
      readonly customEmojiSkipped: number;
      readonly dmMessages: number;
      readonly dmConversations: number;
      readonly channelsFolded: number;
      readonly memories: number;
      readonly windowDays: number;
    }
  | {
      readonly kind: "failed";
      readonly stage: FailedStage;
      readonly code: FailureCode;
      readonly messages: number;
    };

export type HomeCardView = HomeCardStage & { readonly provider: ChatImportProvider };

export type HomeCardKind = HomeCardView["kind"];

export type HomeCardWorkingView = Extract<
  HomeCardView,
  {
    readonly kind:
      | "parsing"
      | "readingHistory"
      | "importing"
      | "promoting"
      | "downloadingFiles"
      | "remembering";
  }
>;

const HOME_CARD_STEPS: ReadonlyArray<ChatImportRow["wizardStep"]> = ["export", "done"];

const WORKING_TRACK_STATUSES: ReadonlyArray<TrackStatus> = ["queued", "running"];

const TERMINAL_TRACK_STATUSES: ReadonlyArray<TrackStatus> = ["completed", "skipped", "failed"];

const READING_PART_STATUSES: ReadonlyArray<PartStatus> = ["uploaded", "inspecting", "inspected"];

const TITLE_KEYS: Record<HomeCardKind, keyof typeof HOME_CARD_TITLES> = {
  awaitingExport: "awaitingExport",
  uploading: "uploading",
  parsing: "inspecting",
  readingHistory: "readingHistory",
  importing: "importing",
  promoting: "importing",
  downloadingFiles: "files",
  remembering: "remembering",
  done: "done",
  failed: "failed",
};

const MINUTE_MS = 60_000;

export const showsHomeCard = (row: ChatImportRow | null | undefined): row is ChatImportRow =>
  row !== null &&
  row !== undefined &&
  row.status !== "cancelled" &&
  row.dismissedAt === null &&
  Array.contains(HOME_CARD_STEPS, row.wizardStep);

const PROVIDER_TITLES = {
  slack: HOME_CARD_TITLES,
  discord: DISCORD_HOME_CARD_TITLES,
} satisfies Record<ChatImportProvider, Record<keyof typeof HOME_CARD_TITLES, string>>;

export const homeCardTitle = (view: HomeCardView) => {
  const titles = PROVIDER_TITLES[view.provider];

  return view.kind === "done" && !importedHistory(view)
    ? titles.doneWithoutHistory
    : titles[TITLE_KEYS[view.kind]];
};

export const historySource = ({ provider, source }: Pick<ChatImportRow, "provider" | "source">) =>
  provider === "discord" && source === "oauth" ? ("server" as const) : ("export" as const);

export const isTerminalView = (view: HomeCardView) =>
  view.kind === "done" || view.kind === "failed";

const isOpenReservation = (part: ExportPartRow, parts: ReadonlyArray<ExportPartRow>) =>
  part.status === "reserved" &&
  !Array.some(parts, (other) => other.status !== "reserved" && sameExportPart(other, part));

const doneView = (row: StageRow): HomeCardStage => ({
  kind: "done",
  historySource: historySource(row),
  messages: row.messagesImported,
  conversations: row.conversationsPromoted,
  files: row.filesDownloaded,
  customEmoji: row.customEmojiImported,
  customEmojiSkipped: row.customEmojiSkipped,
  dmMessages: row.dmMessagesImported,
  dmConversations: row.dmConversationsImported,
  channelsFolded: row.channelsFolded,
  memories: row.memoriesImported,
  windowDays: row.windowDays,
});

const downloadingFiles = (row: StageRow): HomeCardStage => ({
  kind: "downloadingFiles",
  downloaded: row.filesDownloaded,
  total: row.filesTotal,
  estimatedEndAt: row.filesEstimatedEndAt,
});

const promotingStage = (row: StageRow): HomeCardStage => ({
  kind: "promoting",
  messages: row.messagesImported,
  threads: row.threadsImported,
});

const remembering = (row: StageRow): HomeCardStage => ({
  kind: "remembering",
  done: row.memoryUnitsDone,
  planned: row.memoryUnitsPlanned,
});

const afterMessagesStage = (row: StageRow): HomeCardStage => {
  if (Array.contains(WORKING_TRACK_STATUSES, row.filesStatus)) return downloadingFiles(row);
  if (!Array.contains(TERMINAL_TRACK_STATUSES, row.filesStatus)) {
    return { kind: "importing", messages: row.messagesImported, threads: row.threadsImported };
  }
  if (Array.contains(WORKING_TRACK_STATUSES, row.memoryStatus)) return remembering(row);

  return row.status === "completed" ? doneView(row) : promotingStage(row);
};

const afterCrawlStage = (row: StageRow, promoting: boolean): HomeCardStage => {
  if (Array.contains(WORKING_TRACK_STATUSES, row.filesStatus)) return downloadingFiles(row);
  if (promoting) return promotingStage(row);
  if (Array.contains(WORKING_TRACK_STATUSES, row.memoryStatus)) return remembering(row);

  return promotingStage(row);
};

const exportStage = (row: StageRow): HomeCardStage => {
  const parts = Array.filter(row.exportParts, (part) => part.status !== "failed");

  if (
    Array.contains(WORKING_TRACK_STATUSES, row.messagesStatus) ||
    Array.some(parts, (part) => part.status === "importing")
  ) {
    return { kind: "importing", messages: row.messagesImported, threads: row.threadsImported };
  }
  if (Array.some(parts, (part) => isOpenReservation(part, parts))) return { kind: "uploading" };
  if (Array.some(parts, (part) => Array.contains(READING_PART_STATUSES, part.status))) {
    return { kind: "parsing", parts: parts.length };
  }

  return { kind: "awaitingExport" };
};

export const promotionPending = ({ groups }: Pick<ChatImportRow, "groups">) =>
  Array.some(
    groups,
    (group) => group.confirmed && group.teamId !== null && group.promotionCompletedAt === null,
  );

const stageOf = (row: StageRow): HomeCardStage => {
  const promoting = promotionPending(row);
  const crawled = historySource(row) === "server";

  if (row.status === "failed") {
    return {
      kind: "failed",
      stage: row.failedStage,
      code: row.failureCode,
      messages: row.messagesImported,
    };
  }
  if (row.status === "completed") return doneView(row);
  if (row.messagesStatus === "completed" && crawled) return afterCrawlStage(row, promoting);
  if (row.messagesStatus === "completed") {
    return promoting ? promotingStage(row) : afterMessagesStage(row);
  }
  if (crawled) {
    return {
      kind: "readingHistory",
      done: row.historyChannelsDone,
      total: row.historyChannelsTotal,
      messages: row.messagesImported,
    };
  }

  return exportStage(row);
};

export const importStage = (row: StageRow): HomeCardView => ({
  ...stageOf(row),
  provider: row.provider,
});

export const etaLine = (estimatedEndAt: number | null, now: number) => {
  if (estimatedEndAt === null || estimatedEndAt <= now) return null;

  const minutes = Math.ceil((estimatedEndAt - now) / MINUTE_MS);
  if (minutes < 60) return m.chat_import_eta_minutes({ count: minutes });

  return m.chat_import_eta_hours({ count: Math.round(minutes / 60) });
};
