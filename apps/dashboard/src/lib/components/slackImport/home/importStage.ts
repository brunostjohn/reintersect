import type { SlackImportRow } from "$lib/components/slackImport/types";
import { m } from "@reintersect/copy/messages";
import { Array } from "effect";
import { HOME_CARD_TITLES, importedHistory } from "$lib/components/slackImport/copy";
import { sameExportPart } from "$lib/components/slackImport/upload/validateExportFile";

type StageRow = Omit<SlackImportRow, "sharedTeams">;

type TrackStatus = SlackImportRow["messagesStatus"];

type ExportPartRow = SlackImportRow["exportParts"][number];

type PartStatus = ExportPartRow["status"];

type FailedStage = SlackImportRow["failedStage"];

type FailureCode = SlackImportRow["failureCode"];

export type HomeCardView =
  | { readonly kind: "awaitingExport" }
  | { readonly kind: "uploading" }
  | { readonly kind: "parsing"; readonly parts: number }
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

export type HomeCardKind = HomeCardView["kind"];

export type HomeCardWorkingView = Extract<
  HomeCardView,
  {
    readonly kind: "parsing" | "importing" | "promoting" | "downloadingFiles" | "remembering";
  }
>;

const HOME_CARD_STEPS: ReadonlyArray<SlackImportRow["wizardStep"]> = ["export", "done"];

const WORKING_TRACK_STATUSES: ReadonlyArray<TrackStatus> = ["queued", "running"];

const TERMINAL_TRACK_STATUSES: ReadonlyArray<TrackStatus> = ["completed", "skipped", "failed"];

const READING_PART_STATUSES: ReadonlyArray<PartStatus> = ["uploaded", "inspecting", "inspected"];

const TITLE_KEYS: Record<HomeCardKind, keyof typeof HOME_CARD_TITLES> = {
  awaitingExport: "awaitingExport",
  uploading: "uploading",
  parsing: "inspecting",
  importing: "importing",
  promoting: "importing",
  downloadingFiles: "files",
  remembering: "remembering",
  done: "done",
  failed: "failed",
};

const MINUTE_MS = 60_000;

export const showsHomeCard = (row: SlackImportRow | null | undefined): row is SlackImportRow =>
  row !== null &&
  row !== undefined &&
  row.status !== "cancelled" &&
  row.dismissedAt === null &&
  Array.contains(HOME_CARD_STEPS, row.wizardStep);

export const homeCardTitle = (view: HomeCardView) =>
  view.kind === "done" && !importedHistory(view)
    ? HOME_CARD_TITLES.doneWithoutHistory
    : HOME_CARD_TITLES[TITLE_KEYS[view.kind]];

export const isTerminalView = (view: HomeCardView) =>
  view.kind === "done" || view.kind === "failed";

const isOpenReservation = (part: ExportPartRow, parts: ReadonlyArray<ExportPartRow>) =>
  part.status === "reserved" &&
  !Array.some(parts, (other) => other.status !== "reserved" && sameExportPart(other, part));

const doneView = (row: StageRow): HomeCardView => ({
  kind: "done",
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

const afterMessagesStage = (row: StageRow): HomeCardView => {
  if (Array.contains(WORKING_TRACK_STATUSES, row.filesStatus)) {
    return {
      kind: "downloadingFiles",
      downloaded: row.filesDownloaded,
      total: row.filesTotal,
      estimatedEndAt: row.filesEstimatedEndAt,
    };
  }
  if (!Array.contains(TERMINAL_TRACK_STATUSES, row.filesStatus)) {
    return { kind: "importing", messages: row.messagesImported, threads: row.threadsImported };
  }
  if (Array.contains(WORKING_TRACK_STATUSES, row.memoryStatus)) {
    return { kind: "remembering", done: row.memoryUnitsDone, planned: row.memoryUnitsPlanned };
  }

  return row.status === "completed"
    ? doneView(row)
    : { kind: "promoting", messages: row.messagesImported, threads: row.threadsImported };
};

export const importStage = (row: StageRow): HomeCardView => {
  const parts = Array.filter(row.exportParts, (part) => part.status !== "failed");
  const promotionPending = Array.some(
    row.groups,
    (group) => group.confirmed && group.teamId !== null && group.promotionCompletedAt === null,
  );
  const counts = { messages: row.messagesImported, threads: row.threadsImported };

  if (row.status === "failed") {
    return {
      kind: "failed",
      stage: row.failedStage,
      code: row.failureCode,
      messages: row.messagesImported,
    };
  }
  if (row.status === "completed") return doneView(row);

  if (row.messagesStatus === "completed") {
    return promotionPending ? { kind: "promoting", ...counts } : afterMessagesStage(row);
  }

  if (
    Array.contains(WORKING_TRACK_STATUSES, row.messagesStatus) ||
    Array.some(parts, (part) => part.status === "importing")
  ) {
    return { kind: "importing", ...counts };
  }
  if (Array.some(parts, (part) => isOpenReservation(part, parts))) return { kind: "uploading" };
  if (Array.some(parts, (part) => Array.contains(READING_PART_STATUSES, part.status))) {
    return { kind: "parsing", parts: parts.length };
  }

  return { kind: "awaitingExport" };
};

export const etaLine = (estimatedEndAt: number | null, now: number) => {
  if (estimatedEndAt === null || estimatedEndAt <= now) return null;

  const minutes = Math.ceil((estimatedEndAt - now) / MINUTE_MS);
  if (minutes < 60) return m.slack_import_eta_minutes({ count: minutes });

  return m.slack_import_eta_hours({ count: Math.round(minutes / 60) });
};
