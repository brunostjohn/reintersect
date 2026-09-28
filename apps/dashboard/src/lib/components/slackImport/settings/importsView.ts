import type {
  SlackImportHistoryRow,
  SlackImportLatestRow,
} from "$lib/components/slackImport/types";
import type {
  ArchiveCircleLink,
  ImportCountLine,
  LatestImportMode,
  LatestImportView,
  PastImportView,
} from "./types";
import { m } from "@reintersect/copy/messages";
import { Array, Option, pipe } from "effect";
import { importStage } from "$lib/components/slackImport/home/importStage";

type ImportRow = SlackImportHistoryRow | SlackImportLatestRow;

interface CountSource {
  readonly id: string;
  readonly count: number;
  readonly label: (count: number) => string;
}

const PROGRESS_STEPS: ReadonlyArray<ImportRow["wizardStep"]> = ["export", "done"];

const FINISHED_STATUSES: ReadonlyArray<ImportRow["status"]> = ["failed", "completed"];

const SOURCE_LABELS: Record<ImportRow["source"], string> = {
  oauth: m.settings_imports_source_oauth(),
  export: m.settings_imports_source_export(),
};

const STATUS_LABELS: Record<ImportRow["status"], string> = {
  active: m.settings_imports_status_active(),
  completed: m.settings_imports_status_completed(),
  failed: m.settings_imports_status_failed(),
  cancelled: m.settings_imports_status_cancelled(),
};

const DATE_FORMAT = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
});

export const formatImportDate = (timestamp: number) => DATE_FORMAT.format(timestamp);

export const importName = (row: ImportRow) =>
  row.slackTeamName ?? m.settings_imports_workspace_fallback();

export const importMeta = (row: ImportRow) =>
  m.settings_imports_meta({
    source: SOURCE_LABELS[row.source],
    date: formatImportDate(row.createdAt),
  });

export const latestImportMode = (row: SlackImportLatestRow | null): LatestImportMode => {
  if (!row || row.status === "cancelled") return "start";
  if (Array.contains(FINISHED_STATUSES, row.status)) return "startOver";
  if (Array.contains(PROGRESS_STEPS, row.wizardStep)) return "progress";

  return "continue";
};

export const latestImportView = (row: SlackImportLatestRow): LatestImportView => {
  if (row.status === "cancelled") return { kind: "cancelled" };
  if (latestImportMode(row) === "continue") return { kind: "setup", step: row.wizardStep };

  return { kind: "stage", view: importStage(row) };
};

export const importCounts = (row: SlackImportLatestRow): ReadonlyArray<ImportCountLine> => {
  const sources: ReadonlyArray<CountSource> = [
    {
      id: "circles",
      count: Array.filter(row.groups, (group) => group.confirmed && group.teamId !== null).length,
      label: (count) => m.slack_import_count_circles({ count }),
    },
    {
      id: "invites",
      count: row.invitedCount,
      label: (count) => m.slack_import_count_invites({ count }),
    },
    {
      id: "messages",
      count: row.messagesImported,
      label: (count) => m.slack_import_count_messages({ count }),
    },
    {
      id: "conversations",
      count: row.conversationsPromoted,
      label: (count) => m.slack_import_count_conversations({ count }),
    },
    {
      id: "files",
      count: row.filesDownloaded,
      label: (count) => m.settings_imports_count_files({ count }),
    },
    {
      id: "emoji",
      count: row.customEmojiImported,
      label: (count) => m.slack_import_count_custom_emoji({ count }),
    },
    {
      id: "bookmarks",
      count: row.bookmarksImported,
      label: (count) => m.slack_import_count_bookmarks({ count }),
    },
    {
      id: "memories",
      count: row.memoriesImported,
      label: (count) => m.slack_import_count_memories({ count }),
    },
    {
      id: "directMessages",
      count: row.dmMessagesImported,
      label: (count) => m.slack_import_count_direct_messages({ count }),
    },
    {
      id: "avatars",
      count: row.avatarsImported,
      label: (count) => m.settings_imports_count_avatars({ count }),
    },
  ];

  return Array.filterMap(sources, ({ id, count, label }) =>
    count > 0 ? Option.some({ id, label: label(count) }) : Option.none(),
  );
};

export const archiveCircles = (
  rows: ReadonlyArray<SlackImportHistoryRow>,
): ReadonlyArray<ArchiveCircleLink> =>
  pipe(
    rows,
    Array.flatMap((row) => row.groups),
    Array.filterMap((group) => Option.fromNullable(group.team)),
    Array.dedupeWith((first, second) => first.id === second.id),
    Array.map(({ id, slug, name, emoji }) => ({ id, slug, name, emoji })),
  );

export const pastImports = (
  rows: ReadonlyArray<SlackImportHistoryRow>,
  latestId: string | undefined,
): ReadonlyArray<PastImportView> =>
  pipe(
    rows,
    Array.filter((row) => row.id !== latestId),
    Array.map((row) => ({
      id: row.id,
      name: importName(row),
      meta: importMeta(row),
      status: STATUS_LABELS[row.status],
      messages:
        row.messagesImported > 0
          ? m.slack_import_count_messages({ count: row.messagesImported })
          : null,
    })),
  );
