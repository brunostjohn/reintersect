import type { QueryResultType } from "@reintersect/database/zero";
import type { ConnectorHistoryDays } from "@reintersect/effect/schema";
import type { queries } from "@reintersect/zero";
import { Array, Order } from "effect";

const DAY_MS = 24 * 60 * 60 * 1000;

const CONNECTOR_IMPORT_ERROR_LINES: Record<string, string> = {
  not_connected: "connect the tool again",
  provider_unavailable: "the tool didn't respond",
};

const HISTORY_DAY_OPTIONS: readonly ConnectorHistoryDays[] = [30, 90, 365];

export type ConnectorImportRow = QueryResultType<
  typeof queries.integrations.connectorImports
>[number];

type ConnectorImportLineRow = Pick<
  ConnectorImportRow,
  "status" | "imported" | "error" | "sinceAt" | "createdAt"
>;

type ConnectorImportTarget = Pick<ConnectorImportRow, "provider" | "externalId" | "createdAt">;

export interface ConnectorLink {
  readonly externalId: string;
  readonly commentBack: boolean;
}

interface ConnectorLinkWindow {
  readonly historyDays: number | null;
}

const toHistoryDays = (days: number | null) =>
  HISTORY_DAY_OPTIONS.find((option) => option === days) ?? null;

export const agreedHistoryDays = (links: readonly ConnectorLinkWindow[]) => {
  const [first, ...rest] = links;

  if (first === undefined) return null;
  if (rest.some((link) => link.historyDays !== first.historyDays)) return null;

  return toHistoryDays(first.historyDays);
};

export interface ConnectorLinkState {
  readonly linked: boolean;
  readonly everyone: boolean;
  readonly commentBack: boolean;
}

export interface WorkspaceGithubRepository {
  readonly id: number;
  readonly fullName: string;
  readonly defaultBranch: string;
  readonly private: boolean;
}

interface ConnectorLinkStateOptions {
  readonly externalId: string;
  readonly circleLinks: readonly ConnectorLink[];
  readonly workspaceLinks: readonly ConnectorLink[];
}

export const connectorLinkState = ({
  externalId,
  circleLinks,
  workspaceLinks,
}: ConnectorLinkStateOptions): ConnectorLinkState => {
  const circleLink = circleLinks.find((link) => link.externalId === externalId);
  const workspaceLink = workspaceLinks.find((link) => link.externalId === externalId);

  return {
    linked: circleLink !== undefined,
    everyone: workspaceLink !== undefined,
    commentBack: (circleLink ?? workspaceLink)?.commentBack ?? true,
  };
};

const NAME_COLLATOR = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });

const collatorOrder: Order.Order<string> = (self, that) =>
  Order.number(NAME_COLLATOR.compare(self, that), 0);

export const orderByName = <T>(rows: readonly T[], namesOf: (row: T) => readonly string[]) =>
  Array.sort(rows, Order.mapInput(Order.array(collatorOrder), namesOf));

export const connectorImportKey = (provider: string, externalId: string) =>
  `${provider}:${externalId}`;

export const latestConnectorImports = <T extends ConnectorImportTarget>(rows: readonly T[]) =>
  new Map(
    [...rows]
      .sort((first, second) => first.createdAt - second.createdAt)
      .map((row) => [connectorImportKey(row.provider, row.externalId), row] as const),
  );

const importedItems = (imported: number) => (imported === 1 ? "1 item" : `${imported} items`);

const failedImportLine = (error: string | null) => {
  if (error === null) return "Import failed";

  const known = CONNECTOR_IMPORT_ERROR_LINES[error];

  return known === undefined ? `Import failed (${error})` : `Import failed, ${known}`;
};

export const connectorImportLine = ({
  status,
  imported,
  error,
  sinceAt,
  createdAt,
}: ConnectorImportLineRow) => {
  if (status === "skipped_unpaid") return "History import needs a paid plan";
  if (status === "failed") return failedImportLine(error);

  const days = Math.round((createdAt - sinceAt) / DAY_MS);

  if (status === "done") return `Imported ${importedItems(imported)} from the last ${days} days`;

  return `Importing the last ${days} days · ${imported} imported`;
};
