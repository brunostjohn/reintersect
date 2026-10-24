import type {
  PoolRow,
  WorkspaceModelAccountRecord,
  WorkspaceModelShareRecord,
} from "$lib/components/ui/settings/parts/agents/poolRows";
import { describe, expect, it } from "vitest";
import {
  poolGroups,
  poolRowActions,
  poolRows,
  poolStatus,
  summarizePool,
  toModelShareReserve,
} from "$lib/components/ui/settings/parts/agents/poolRows";
import { storyAccount, storyPoolRow } from "$lib/components/ui/settings/parts/agents/storyPool";

const MINUTE = 60 * 1000;

const HOUR = 60 * MINUTE;

const NOW = new Date(2026, 9, 22, 12, 0, 0);

const at = (offset: number) => NOW.getTime() + offset;

const account = (id: string, overrides: Parameters<typeof storyAccount>[1] = { id }) =>
  storyAccount(NOW.getTime(), { ...overrides, id });

const sharedOwner = (memberId: string, reservePercent: 25 | 50 | 75 = 50) => ({
  kind: "shared" as const,
  sharerName: "Mia",
  sharedByMemberId: memberId,
  reservePercent,
});

const workspaceRecord = (id: string) =>
  ({ ...account(id), organizationId: "org_1" }) as unknown as WorkspaceModelAccountRecord;

const shareRecord = (authId: string, auth: unknown) =>
  ({
    organizationId: "org_1",
    authId,
    sharedByMemberId: "member_mia",
    reservePercent: 25,
    createdAt: 0,
    updatedAt: 0,
    auth,
    sharedByMember: { id: "member_mia", user: { name: "Mia" } },
  }) as unknown as WorkspaceModelShareRecord;

describe("poolRows", () => {
  it("lists workspace subscriptions before shared ones", () => {
    const rows = poolRows({
      workspaceAccounts: [workspaceRecord("ws_1")],
      shares: [shareRecord("auth_mia", account("auth_mia"))],
    });

    expect(rows.map(({ id, owner }) => [id, owner.kind])).toStrictEqual([
      ["ws_1", "workspace"],
      ["auth_mia", "shared"],
    ]);
  });

  it("names who shared an account and how much they keep", () => {
    const [row] = poolRows({
      workspaceAccounts: [],
      shares: [shareRecord("auth_mia", account("auth_mia"))],
    });

    expect(row?.owner).toStrictEqual({
      kind: "shared",
      sharerName: "Mia",
      sharedByMemberId: "member_mia",
      reservePercent: 25,
    });
  });

  it("skips a share whose account isn't synced yet", () => {
    expect(
      poolRows({ workspaceAccounts: [], shares: [shareRecord("auth_mia", undefined)] }),
    ).toStrictEqual([]);
  });
});

describe("toModelShareReserve", () => {
  it("keeps a supported reserve and falls back to half for anything else", () => {
    expect(toModelShareReserve(75)).toBe(75);
    expect(toModelShareReserve(40)).toBe(50);
  });
});

describe("poolStatus", () => {
  it("is ready with headroom", () => {
    expect(poolStatus(storyPoolRow(account("ws_1")), NOW)).toStrictEqual({ kind: "ready" });
  });

  it("asks for a reconnect before anything else", () => {
    const row = storyPoolRow(
      account("ws_1", { id: "ws_1", refreshFailedAt: at(-HOUR), limitedUntil: at(HOUR) }),
    );

    expect(poolStatus(row, NOW)).toStrictEqual({ kind: "reconnect" });
  });

  it("is limited until the account's own limit lifts", () => {
    const row = storyPoolRow(account("ws_1", { id: "ws_1", limitedUntil: at(2 * HOUR) }));

    expect(poolStatus(row, NOW)).toStrictEqual({ kind: "limited", until: new Date(at(2 * HOUR)) });
  });

  it("stops a shared account once only the owner's reserve is left", () => {
    const row: PoolRow = storyPoolRow(
      account("auth_mia", {
        id: "auth_mia",
        sessionUsedPercent: 52,
        sessionResetsAt: at(3 * HOUR),
        weeklyUsedPercent: 10,
      }),
      sharedOwner("member_mia", 50),
    );

    expect(poolStatus(row, NOW)).toStrictEqual({ kind: "limited", until: new Date(at(3 * HOUR)) });
  });

  it("waits for the later window when both reach the reserve", () => {
    const row = storyPoolRow(
      account("auth_mia", {
        id: "auth_mia",
        sessionUsedPercent: 80,
        sessionResetsAt: at(HOUR),
        weeklyUsedPercent: 80,
        weeklyResetsAt: at(30 * HOUR),
      }),
      sharedOwner("member_mia", 25),
    );

    expect(poolStatus(row, NOW)).toStrictEqual({ kind: "limited", until: new Date(at(30 * HOUR)) });
  });

  it("ignores the reserve on a workspace subscription", () => {
    const row = storyPoolRow(account("ws_1", { id: "ws_1", sessionUsedPercent: 90 }));

    expect(poolStatus(row, NOW)).toStrictEqual({ kind: "ready" });
  });
});

describe("poolRowActions", () => {
  const workspaceRow = storyPoolRow(account("ws_1"));
  const miaShare = storyPoolRow(account("auth_mia"), sharedOwner("member_mia"));

  it("lets admins reconnect and remove workspace subscriptions", () => {
    expect(
      poolRowActions({ row: workspaceRow, viewerMemberId: "member_admin", isAdmin: true }),
    ).toStrictEqual(["reconnect", "remove"]);
  });

  it("gives members nothing to do on a workspace subscription", () => {
    expect(
      poolRowActions({ row: workspaceRow, viewerMemberId: "member_mia", isAdmin: false }),
    ).toStrictEqual([]);
  });

  it("lets the sharer change what they keep or stop sharing", () => {
    expect(
      poolRowActions({ row: miaShare, viewerMemberId: "member_mia", isAdmin: true }),
    ).toStrictEqual(["changeReserve", "stopSharing"]);
  });

  it("lets an admin remove someone else's share", () => {
    expect(
      poolRowActions({ row: miaShare, viewerMemberId: "member_admin", isAdmin: true }),
    ).toStrictEqual(["remove"]);
  });
});

describe("summarizePool", () => {
  const busyShare = storyPoolRow(
    account("auth_mia", {
      id: "auth_mia",
      sessionUsedPercent: 60,
      sessionResetsAt: at(3 * HOUR),
      weeklyUsedPercent: 20,
    }),
    sharedOwner("member_mia", 50),
  );

  it("counts a shared account past its reserve as limited, not ready", () => {
    const summary = summarizePool(
      [
        storyPoolRow(account("ws_1")),
        busyShare,
        storyPoolRow(account("ws_2", { id: "ws_2", refreshFailedAt: at(-HOUR) })),
      ],
      NOW,
    );

    expect(summary).toMatchObject({
      total: 3,
      ready: 1,
      limited: 1,
      needsReconnect: 1,
      nextAccountId: null,
    });
    expect(summary.pool?.soonestReset).toStrictEqual(new Date(at(3 * HOUR)));
  });

  it("averages only the accounts the pool can use", () => {
    const summary = summarizePool(
      [
        storyPoolRow(
          account("ws_1", { id: "ws_1", sessionUsedPercent: 18, weeklyUsedPercent: 32 }),
        ),
        storyPoolRow(
          account("ws_2", { id: "ws_2", sessionUsedPercent: 40, weeklyUsedPercent: 10 }),
        ),
        busyShare,
      ],
      NOW,
    );

    expect(summary.pool?.meters.map(({ kind, percent }) => [kind, percent])).toStrictEqual([
      ["session", 29],
      ["weekly", 21],
    ]);
  });

  it("has no average for a single account", () => {
    expect(summarizePool([storyPoolRow(account("ws_1"))], NOW).pool).toBeNull();
  });
});

describe("poolGroups", () => {
  it("groups Claude before Codex and keeps workspace subscriptions ahead of shares", () => {
    const groups = poolGroups(
      [
        storyPoolRow(account("ws_codex", { id: "ws_codex", provider: "OpenAICodex" })),
        storyPoolRow(account("ws_claude")),
        storyPoolRow(account("auth_mia"), sharedOwner("member_mia")),
      ],
      NOW,
    );

    expect(
      groups.map(({ provider, rows, accounts }) => [
        provider,
        rows.map(({ id }) => id),
        accounts.map(({ id }) => id),
      ]),
    ).toStrictEqual([
      ["AnthropicClaudeCode", ["ws_claude", "auth_mia"], ["ws_claude", "auth_mia"]],
      ["OpenAICodex", ["ws_codex"], ["ws_codex"]],
    ]);
  });

  it("leaves out a provider the pool has no accounts for", () => {
    expect(
      poolGroups([storyPoolRow(account("ws_claude"))], NOW).map(({ provider }) => provider),
    ).toStrictEqual(["AnthropicClaudeCode"]);
  });
});
