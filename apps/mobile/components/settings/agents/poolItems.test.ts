/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import type { WorkspaceModelAccountRecord, WorkspaceModelShareRecord } from "./poolItems";
import type { ProviderAccountRecord } from "./providerAccounts";
import type { PoolRow } from "./types";
import {
  accountShare,
  poolRowActions,
  poolRows,
  poolSectionItems,
  poolStatusLine,
  shareableAccounts,
  toModelShareReserve,
} from "./poolItems";

jest.mock("@/lib/calendarTime", () => ({ CLOCK_HOUR_OPTIONS: {} }));

const MINUTE = 60_000;

const HOUR = 60 * MINUTE;

const NOW = Date.UTC(2026, 9, 22, 12);

const at = (offset: number) => NOW + offset;

const record = (id: string, overrides: Partial<ProviderAccountRecord> = {}) =>
  ({
    id,
    provider: "AnthropicClaudeCode",
    accountEmail: null,
    accountKind: "Organization",
    organizationName: null,
    planName: null,
    refreshFailedAt: null,
    createdAt: at(-30 * 24 * HOUR),
    sessionUsedPercent: 18,
    sessionResetsAt: at(3 * HOUR),
    weeklyUsedPercent: 32,
    weeklyResetsAt: at(4 * 24 * HOUR),
    usingExtraUsage: false,
    usageObservedAt: at(-3 * MINUTE),
    limitedUntil: null,
    scopedLimits: [],
    ...overrides,
  }) as unknown as ProviderAccountRecord;

const workspaceRecord = (id: string, overrides: Partial<ProviderAccountRecord> = {}) =>
  ({ ...record(id, overrides), organizationId: "org_1" }) as unknown as WorkspaceModelAccountRecord;

const shareRecord = (auth: ProviderAccountRecord | undefined, reservePercent = 50) =>
  ({
    organizationId: "org_1",
    authId: auth?.id ?? "auth_missing",
    sharedByMemberId: "member_mia",
    reservePercent,
    createdAt: 0,
    updatedAt: 0,
    auth,
    sharedByMember: { id: "member_mia", user: { name: "Mia" } },
  }) as unknown as WorkspaceModelShareRecord;

const onlyRow = (rows: readonly PoolRow[]) => {
  const [row] = rows;

  if (row === undefined) throw new Error("expected a pool row");

  return row;
};

const workspaceRow = (overrides: Partial<ProviderAccountRecord> = {}) =>
  onlyRow(
    poolRows({ workspaceAccounts: [workspaceRecord("ws_1", overrides)], shares: [], now: NOW }),
  );

const sharedRow = (overrides: Partial<ProviderAccountRecord>, reservePercent: number) =>
  onlyRow(
    poolRows({
      workspaceAccounts: [],
      shares: [shareRecord(record("auth_mia", overrides), reservePercent)],
      now: NOW,
    }),
  );

describe("poolRows", () => {
  it("lists workspace subscriptions before shared ones", () => {
    const rows = poolRows({
      workspaceAccounts: [workspaceRecord("ws_1")],
      shares: [shareRecord(record("auth_mia"))],
      now: NOW,
    });

    expect(rows.map(({ id, owner }) => [id, owner.kind])).toEqual([
      ["ws_1", "workspace"],
      ["auth_mia", "shared"],
    ]);
  });

  it("names who shared an account and how much they keep", () => {
    const row = sharedRow({}, 25);

    expect(row.owner).toEqual({
      kind: "shared",
      sharerName: "Mia",
      sharedByMemberId: "member_mia",
      reservePercent: 25,
    });
    expect(row.title).toBe("Shared by Mia");
    expect(row.qualifier).toBe("Keeps 25%");
  });

  it("labels a workspace subscription by its email", () => {
    const row = workspaceRow({ accountEmail: "ops@acme.com" });

    expect([row.title, row.qualifier]).toEqual(["ops@acme.com", "Workspace"]);
  });

  it("skips a share whose account isn't synced yet", () => {
    expect(poolRows({ workspaceAccounts: [], shares: [shareRecord(undefined)], now: NOW })).toEqual(
      [],
    );
  });
});

describe("toModelShareReserve", () => {
  it("keeps a supported reserve and falls back to half for anything else", () => {
    expect(toModelShareReserve(75)).toBe(75);
    expect(toModelShareReserve(40)).toBe(50);
  });
});

describe("pool status", () => {
  it("is ready with headroom", () => {
    expect(workspaceRow().status).toEqual({ kind: "ready" });
  });

  it("asks for a reconnect before anything else", () => {
    expect(workspaceRow({ refreshFailedAt: at(-HOUR), limitedUntil: at(HOUR) }).status).toEqual({
      kind: "reconnect",
    });
  });

  it("is limited until the account's own limit lifts", () => {
    expect(workspaceRow({ limitedUntil: at(2 * HOUR) }).status).toEqual({
      kind: "limited",
      until: at(2 * HOUR),
    });
  });

  it("stops a shared account once only the owner's reserve is left", () => {
    const row = sharedRow(
      { sessionUsedPercent: 52, sessionResetsAt: at(3 * HOUR), weeklyUsedPercent: 10 },
      50,
    );

    expect(row.status).toEqual({ kind: "limited", until: at(3 * HOUR) });
  });

  it("waits for the later window when both reach the reserve", () => {
    const row = sharedRow(
      {
        sessionUsedPercent: 80,
        sessionResetsAt: at(HOUR),
        weeklyUsedPercent: 80,
        weeklyResetsAt: at(30 * HOUR),
      },
      25,
    );

    expect(row.status).toEqual({ kind: "limited", until: at(30 * HOUR) });
  });

  it("ignores the reserve on a workspace subscription", () => {
    expect(workspaceRow({ sessionUsedPercent: 90 }).status).toEqual({ kind: "ready" });
  });
});

describe("poolRowActions", () => {
  const miaShare = sharedRow({}, 50);

  it("lets admins reconnect and remove workspace subscriptions", () => {
    expect(
      poolRowActions({ row: workspaceRow(), viewerMemberId: "member_admin", isAdmin: true }),
    ).toEqual(["reconnect", "remove"]);
  });

  it("gives members nothing to do on a workspace subscription", () => {
    expect(
      poolRowActions({ row: workspaceRow(), viewerMemberId: "member_mia", isAdmin: false }),
    ).toEqual([]);
  });

  it("lets the sharer change what they keep or stop sharing", () => {
    expect(poolRowActions({ row: miaShare, viewerMemberId: "member_mia", isAdmin: true })).toEqual([
      "changeReserve",
      "stopSharing",
    ]);
  });

  it("lets an admin remove someone else's share", () => {
    expect(
      poolRowActions({ row: miaShare, viewerMemberId: "member_admin", isAdmin: true }),
    ).toEqual(["remove"]);
  });
});

describe("poolStatusLine", () => {
  it("tells admins the pool is empty only when it has no rows", () => {
    expect(poolStatusLine({ isAdmin: true, rowCount: 0, usable: false })).toBe(
      "Reintersect needs a workspace subscription to speak up on its own. Mentions still use your own.",
    );
    expect(poolStatusLine({ isAdmin: true, rowCount: 1, usable: true })).toBeNull();
  });

  it("tells members whether the workspace has a usable subscription", () => {
    expect(poolStatusLine({ isAdmin: false, rowCount: 0, usable: true })).toBe(
      "This workspace has a subscription Reintersect can use.",
    );
  });
});

describe("poolSectionItems", () => {
  const base = { rows: [], statusLine: null, viewerMemberId: "member_admin", isAdmin: true };

  it("paints two skeleton rows while loading and one failure row on error", () => {
    expect(poolSectionItems({ ...base, phase: "loading" }).map((item) => item.kind)).toEqual([
      "skeleton",
      "skeleton",
    ]);
    expect(poolSectionItems({ ...base, phase: "failed" }).map((item) => item.kind)).toEqual([
      "failed",
    ]);
  });

  it("puts the status line first and the add and share actions last", () => {
    const items = poolSectionItems({
      ...base,
      phase: "ready",
      rows: [workspaceRow()],
      statusLine: "Empty",
    });

    expect(items.map((item) => item.key)).toEqual(["status", "row:ws_1", "add", "share"]);
  });

  it("offers only sharing to members", () => {
    const items = poolSectionItems({ ...base, phase: "ready", isAdmin: false });

    expect(items.map((item) => item.kind)).toEqual(["share"]);
  });

  it("disables adding at the workspace limit", () => {
    const rows = Array.from({ length: 10 }, () => workspaceRow());
    const add = poolSectionItems({ ...base, phase: "ready", rows }).find(
      (item) => item.kind === "add",
    );

    expect(add).toEqual({ kind: "add", key: "add", atLimit: true });
  });
});

describe("accountShare", () => {
  it("reports a shared account with what its owner keeps", () => {
    expect(accountShare({ share: { reservePercent: 75 }, workspaceName: "Acme" })).toEqual({
      kind: "shared",
      reservePercent: 75,
    });
  });

  it("offers sharing only once the workspace name is known", () => {
    expect(accountShare({ share: undefined, workspaceName: "Acme" })).toEqual({
      kind: "unshared",
      workspaceName: "Acme",
    });
    expect(accountShare({ share: undefined, workspaceName: undefined })).toEqual({
      kind: "unavailable",
    });
  });
});

describe("shareableAccounts", () => {
  const accounts = [{ id: "a" }, { id: "b" }];

  it("lists accounts that aren't shared yet", () => {
    expect(shareableAccounts({ accounts, shares: [{ authId: "a" }], locked: null })).toEqual([
      { id: "b" },
    ]);
  });

  it("keeps only the locked account", () => {
    expect(shareableAccounts({ accounts, shares: [{ authId: "a" }], locked: "a" })).toEqual([
      { id: "a" },
    ]);
  });
});
