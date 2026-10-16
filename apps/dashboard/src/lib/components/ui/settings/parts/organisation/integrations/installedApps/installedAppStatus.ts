import type { InstallStatusRow } from "./types";
import { m } from "@reintersect/copy/messages";
import { Match } from "effect";
import { formatConnectionDate } from "$lib/components/connections/formatConnectionDate";

export const INSTALLED_APPS_HREF = "/settings/workspace/integrations";

const DATE_CLAUSES = {
  on: (date: string) => m.settings_workspace_integrations_date_on({ date }),
  since: (date: string) => m.settings_workspace_integrations_date_since({ date }),
} satisfies Record<"on" | "since", (date: string) => string>;

const dateClause = (epochMillis: number, word: keyof typeof DATE_CLAUSES) => {
  const formatted = formatConnectionDate(new Date(epochMillis).toISOString());

  return formatted === null ? "" : DATE_CLAUSES[word](formatted);
};

export const installedAppHref = (installId: string) =>
  `/settings/workspace/integrations/apps/${installId}`;

export const installedVersionOf = (row: Pick<InstallStatusRow, "version">) =>
  row.version?.number ?? null;

export const installedAppStateOf = (
  row: Pick<InstallStatusRow, "status" | "deliveryDisabledAt">,
) => {
  if (row.status === "AwaitingReconsent") return "needsReview" as const;
  if (row.status === "Suspended") return "retired" as const;
  if (row.deliveryDisabledAt !== null) return "eventsPaused" as const;

  return "active" as const;
};

const installedLine = (row: InstallStatusRow) => {
  const version = installedVersionOf(row);
  const clause = dateClause(row.createdAt, "on");

  return version === null
    ? m.settings_workspace_integrations_app_installed_line_unversioned({ dateClause: clause })
    : m.settings_workspace_integrations_app_installed_line({ version, dateClause: clause });
};

export const installedAppRowDetail = (row: InstallStatusRow) =>
  Match.value(installedAppStateOf(row)).pipe(
    Match.when("needsReview", () => m.settings_workspace_integrations_app_needs_review_line()),
    Match.when("retired", () => m.settings_workspace_integrations_app_retired_line()),
    Match.when("eventsPaused", () =>
      m.settings_workspace_integrations_app_events_paused_line({
        dateClause: dateClause(row.deliveryDisabledAt ?? row.createdAt, "since"),
      }),
    ),
    Match.when("active", () => installedLine(row)),
    Match.exhaustive,
  );

export const installedAppFacts = (row: InstallStatusRow) => {
  const installedBy = row.installedByMember?.user?.name ?? null;
  const byClause =
    installedBy === null
      ? ""
      : m.settings_workspace_integrations_installed_by_clause({ installedBy });

  return `${installedLine(row)}${byClause}`;
};

export const eventsPausedClause = (row: Pick<InstallStatusRow, "deliveryDisabledAt">) =>
  row.deliveryDisabledAt === null ? "" : dateClause(row.deliveryDisabledAt, "on");
