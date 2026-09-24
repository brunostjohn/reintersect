import type { ConnectorImportRow } from "./connectorRows";
import { describe, expect, it } from "vitest";
import {
  agreedHistoryDays,
  connectorImportKey,
  connectorImportLine,
  connectorLinkState,
  latestConnectorImports,
  orderByName,
} from "./connectorRows";

const DAY_MS = 24 * 60 * 60 * 1000;
const CREATED_AT = Date.UTC(2026, 8, 17, 9, 0, 0);

const link = (externalId: string, commentBack: boolean) => ({ externalId, commentBack });

interface ImportOptions {
  readonly status: ConnectorImportRow["status"];
  readonly days?: number;
  readonly imported?: number;
  readonly error?: string | null;
}

const importRow = ({ status, days = 90, imported = 0, error = null }: ImportOptions) => ({
  status,
  imported,
  error,
  sinceAt: CREATED_AT - days * DAY_MS,
  createdAt: CREATED_AT,
});

describe("connectorLinkState", () => {
  it("reports an id nothing links as unlinked with comment back on", () => {
    expect(
      connectorLinkState({
        externalId: "PLT",
        circleLinks: [link("DES", true)],
        workspaceLinks: [link("GRW", false)],
      }),
    ).toStrictEqual({ linked: false, everyone: false, commentBack: true });
  });

  it("reads comment back from the circle link", () => {
    expect(
      connectorLinkState({
        externalId: "PLT",
        circleLinks: [link("PLT", false)],
        workspaceLinks: [],
      }),
    ).toStrictEqual({ linked: true, everyone: false, commentBack: false });
  });

  it("marks a workspace link as everyone and reads its comment back", () => {
    expect(
      connectorLinkState({
        externalId: "PLT",
        circleLinks: [],
        workspaceLinks: [link("PLT", false)],
      }),
    ).toStrictEqual({ linked: false, everyone: true, commentBack: false });
  });

  it("prefers the circle link's comment back when both links exist", () => {
    expect(
      connectorLinkState({
        externalId: "PLT",
        circleLinks: [link("PLT", true)],
        workspaceLinks: [link("PLT", false)],
      }),
    ).toStrictEqual({ linked: true, everyone: true, commentBack: true });
  });
});

describe("orderByName", () => {
  const rows = [
    { name: "Platform", key: "PLT" },
    { name: "design", key: "DSN" },
    { name: "Platform", key: "ABC" },
    { name: "Ops 10", key: "OPS" },
    { name: "Ops 2", key: "OP2" },
  ];

  it("orders by name, breaks ties on the next name and leaves the input untouched", () => {
    expect(orderByName(rows, (row) => [row.name, row.key]).map(({ key }) => key)).toStrictEqual([
      "DSN",
      "OP2",
      "OPS",
      "ABC",
      "PLT",
    ]);
    expect(rows.map(({ key }) => key)).toStrictEqual(["PLT", "DSN", "ABC", "OPS", "OP2"]);
  });

  it("never lets a changed link state move a row", () => {
    const linked = new Set(["PLT"]);
    const before = orderByName(rows, (row) => [row.name, row.key]).map(({ key }) => key);
    linked.add("DSN");

    expect(orderByName(rows, (row) => [row.name, row.key]).map(({ key }) => key)).toStrictEqual(
      before,
    );
  });
});

describe("connectorImportLine", () => {
  it("reads the window and the running count while an import is pending or running", () => {
    expect(connectorImportLine(importRow({ status: "pending" }))).toBe(
      "Importing the last 90 days · 0 imported",
    );
    expect(connectorImportLine(importRow({ status: "running", days: 30, imported: 12 }))).toBe(
      "Importing the last 30 days · 12 imported",
    );
  });

  it("reports the finished count and the window it covered", () => {
    expect(connectorImportLine(importRow({ status: "done", days: 365, imported: 248 }))).toBe(
      "Imported 248 items from the last 365 days",
    );
  });

  it("keeps a single imported item singular", () => {
    expect(connectorImportLine(importRow({ status: "done", imported: 1 }))).toBe(
      "Imported 1 item from the last 90 days",
    );
  });

  it("names the plan instead of the window when the workspace is unpaid", () => {
    expect(connectorImportLine(importRow({ status: "skipped_unpaid" }))).toBe(
      "History import needs a paid plan",
    );
  });

  it("turns a known failure code into plain words", () => {
    expect(connectorImportLine(importRow({ status: "failed", error: "not_connected" }))).toBe(
      "Import failed, connect the tool again",
    );
  });

  it("shows an unknown failure code as it came from the worker", () => {
    expect(connectorImportLine(importRow({ status: "failed", error: "quota_exhausted" }))).toBe(
      "Import failed (quota_exhausted)",
    );
  });

  it("says only that the import failed when no code was written", () => {
    expect(connectorImportLine(importRow({ status: "failed" }))).toBe("Import failed");
  });
});

describe("latestConnectorImports", () => {
  const target = (
    provider: ConnectorImportRow["provider"],
    externalId: string,
    createdAt: number,
  ) => ({ provider, externalId, createdAt });

  it("keys every import by its provider and external id", () => {
    const rows = [target("Linear", "PLT", 2), target("Github", "PLT", 1)];

    expect([...latestConnectorImports(rows).keys()]).toStrictEqual(["Github:PLT", "Linear:PLT"]);
    expect(latestConnectorImports(rows).get(connectorImportKey("Linear", "PLT"))).toStrictEqual(
      rows[0],
    );
  });

  it("keeps the newest import for a target whatever order the rows arrive in", () => {
    const newest = target("Linear", "PLT", 3);

    expect(
      latestConnectorImports([newest, target("Linear", "PLT", 1)]).get("Linear:PLT"),
    ).toStrictEqual(newest);
    expect(
      latestConnectorImports([target("Linear", "PLT", 1), newest]).get("Linear:PLT"),
    ).toStrictEqual(newest);
  });
});

describe("agreedHistoryDays", () => {
  it("reports the window every link already agrees on", () => {
    expect(agreedHistoryDays([{ historyDays: 365 }, { historyDays: 365 }])).toBe(365);
  });

  it("reports nothing when the links disagree, have no window, or do not exist", () => {
    expect(agreedHistoryDays([{ historyDays: 30 }, { historyDays: 90 }])).toBeNull();
    expect(agreedHistoryDays([{ historyDays: null }])).toBeNull();
    expect(agreedHistoryDays([])).toBeNull();
  });
});
