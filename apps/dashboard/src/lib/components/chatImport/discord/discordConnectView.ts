import type { ChatImportChannelRow, ChatImportRow } from "$lib/components/chatImport/types";
import type {
  DiscordConnectFailure,
  DiscordConnectView,
  DiscordExportFailure,
  DiscordRecovery,
  DiscordServerMark,
} from "./types";
import { Array, Option, pipe, Record } from "effect";

const CONNECT_FAILURE_PARAMS: Record.ReadonlyRecord<string, DiscordConnectFailure> = {
  denied: "denied",
  expired: "expired",
  missing_permissions: "missingPermissions",
  failed: "failed",
};

const RECONNECT_FAILURE_CODES: ReadonlyArray<ChatImportRow["failureCode"]> = [
  "authRevoked",
  "scopeMissing",
];

const WORKING_TRACK_STATUSES: ReadonlyArray<ChatImportRow["snapshotStatus"]> = [
  "queued",
  "running",
];

const FORUM_KINDS: ReadonlyArray<ChatImportChannelRow["kind"]> = ["forum", "media"];

const ARCHIVE_FAILED_STAGES: ReadonlyArray<ChatImportRow["failedStage"]> = ["export", "snapshot"];

export const parseDiscordConnectFailure = (value: string | null) =>
  pipe(
    Option.fromNullable(value),
    Option.flatMap((param) => Record.get(CONNECT_FAILURE_PARAMS, param)),
  );

interface BotFailure {
  readonly failure: DiscordConnectFailure;
  readonly recovery: DiscordRecovery;
}

const botFailure = (row: ChatImportRow): Option.Option<BotFailure> => {
  if (row.source !== "oauth") return Option.none();

  const reconnect = { kind: "reconnect", importId: row.id } as const;

  if (row.status === "failed" && row.failureCode === "missingPermissions") {
    return Option.some({ failure: "missingPermissions", recovery: reconnect });
  }
  if (row.status === "failed" && row.failureCode === "botRemoved") {
    return Option.some({ failure: "botRemoved", recovery: reconnect });
  }
  if (
    row.status === "failed" &&
    (row.failedStage === "oauth" || Array.contains(RECONNECT_FAILURE_CODES, row.failureCode))
  ) {
    return Option.some({ failure: "failed", recovery: reconnect });
  }
  if (
    row.snapshotStatus === "failed" ||
    (row.status === "failed" && row.failedStage === "snapshot")
  ) {
    return Option.some({ failure: "snapshot", recovery: { kind: "retry", importId: row.id } });
  }

  return Option.none();
};

const archiveFailure = (row: ChatImportRow): DiscordExportFailure | null => {
  if (row.status !== "failed" || !Array.contains(ARCHIVE_FAILED_STAGES, row.failedStage)) {
    return null;
  }
  if (row.failureCode === "exportMarkdownRendered") return "markdownRendered";

  return row.failureCode === "exportInvalid" ? "invalid" : "failed";
};

const serverMark = (row: ChatImportRow | null | undefined): DiscordServerMark => ({
  organizationId: row?.organizationId ?? null,
  name: row?.sourceWorkspaceName ?? null,
  iconUrl: row?.sourceWorkspaceIconUrl ?? null,
});

const workingView = (row: ChatImportRow | null | undefined): DiscordConnectView => {
  const forumCount = Array.filter(row?.channels ?? [], (channel) =>
    Array.contains(FORUM_KINDS, channel.kind),
  ).length;

  return {
    kind: "working",
    server: serverMark(row),
    channelCount: Math.max((row?.channelCount ?? 0) - forumCount, 0),
    forumCount,
    personCount: row?.personCount ?? 0,
    proposalStatus: row?.proposalStatus ?? "idle",
  };
};

const exportView = (importId: string, row: ChatImportRow | null | undefined) => ({
  kind: "export" as const,
  importId,
  failure: row?.id === importId ? archiveFailure(row) : null,
});

interface DiscordConnectViewOptions {
  readonly row: ChatImportRow | null | undefined;
  readonly failure: Option.Option<DiscordConnectFailure>;
  readonly redirecting: boolean;
  readonly completing: boolean;
  readonly exportImportId: Option.Option<string>;
}

export const discordConnectView = ({
  row,
  failure,
  redirecting,
  completing,
  exportImportId,
}: DiscordConnectViewOptions): DiscordConnectView => {
  if (redirecting) return { kind: "redirecting" };
  if (completing || (row && Array.contains(WORKING_TRACK_STATUSES, row.snapshotStatus))) {
    return workingView(row);
  }
  if (Option.isSome(exportImportId)) return exportView(exportImportId.value, row);

  const failed = row ? botFailure(row) : Option.none();

  if (Option.isSome(failed)) {
    return { kind: "failed", ...failed.value, serverName: row?.sourceWorkspaceName ?? null };
  }
  if (row?.source === "export") return exportView(row.id, row);
  if (Option.isSome(failure)) {
    return {
      kind: "failed",
      failure: failure.value,
      serverName: null,
      recovery: { kind: "begin" },
    };
  }
  if (row?.connectedAt) return { kind: "connected", server: serverMark(row) };

  return { kind: "idle" };
};

export const takesOverWizard = (view: DiscordConnectView) =>
  view.kind === "working" || view.kind === "failed";
